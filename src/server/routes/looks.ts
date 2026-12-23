import { Router } from 'express';

import type { Look } from '../../types/look.js';
import { createId } from '../../utils/createId.js';
import type { CommentSessions } from '../commentSessions.js';
import { enclosing, lookAround } from '../lookAround.js';
import { repositoryRelativePath } from '../repositoryPath.js';
import type { ReviewedDiff } from '../reviewedDiff.js';

import { readText } from './readText.js';

type Options = {
  sessions: CommentSessions;
  diff: ReviewedDiff;
  repoPath: string;
  /** Called when an agent takes questions, so it has work to do. */
  onTaken: () => void;
};

/** Looking closer at code, and the design questions the reviewer asks there. */
export function lookRoutes({ sessions, diff, repoPath, onTaken }: Options): Router {
  const router = Router();

  router.get('/api/look-around', async (req, res) => {
    const { file, line, name } = req.query;
    const path = repositoryRelativePath(repoPath, file);
    if (diff.isStdin || !path.ok) {
      res.status(400).json({ error: path.ok ? 'There is no code to look at' : path.error });
      return;
    }
    try {
      const around = await lookAround({
        repoPath,
        ref: diff.ref,
        read: (path) => diff.readFile(path),
        file: path.path,
        line: Number(line) || 1,
        name: typeof name === 'string' ? name : undefined,
      });
      res.json({
        ...around,
        code: (await diff.readFile(path.path))
          .split('\n')
          .slice(around.start - 1, around.end)
          .join('\n'),
      });
    } catch {
      res.status(404).json({ error: 'File not found' });
    }
  });

  router.get('/api/looks', (req, res) => {
    res.json({ looks: sessions.sessionIn(req.query).looks });
  });

  // The reviewer asks about a spot. It reaches a waiting agent without starting a round.
  router.post('/api/looks', async (req, res) => {
    const question = readText(req.body, 'body');
    const file = readText(req.body, 'file');
    const { id, start, end, viewing } = (req.body ?? {}) as Partial<Look> & {
      viewing?: unknown;
    };
    const session = sessions.sessionIn(req.query);
    const known = session.looks.find((look) => look.id === id);
    const isSpot = file !== null && Number.isInteger(start) && Number.isInteger(end);
    if (!question || (!known && !isSpot)) {
      res.status(400).json({ error: 'A question needs text and a place in the code' });
      return;
    }
    const message = {
      id: createId(),
      from: 'reviewer' as const,
      body: question,
      at: new Date().toISOString(),
      ...(typeof viewing === 'string' && viewing && { viewing }),
    };
    const spotPath = repositoryRelativePath(repoPath, file);
    const name =
      known || !spotPath.ok
        ? undefined
        : await diff.readFile(spotPath.path).then(
            (text) => enclosing(text.split('\n'), Number(start))?.name,
            () => undefined,
          );
    const look: Look = known
      ? { ...known, threadId: undefined, messages: [...known.messages, message] }
      : {
          id: createId().slice(0, 8),
          file: file ?? '',
          start: Number(start),
          end: Number(end),
          ...(name && { name }),
          messages: [message],
        };
    sessions.saveLooks(session, [...session.looks.filter((other) => other.id !== look.id), look]);
    res.json({ look });
  });

  // Hands the open questions to the agent, once each.
  router.post('/api/looks/take', (_req, res) => {
    const text = sessions.takeQuestions();
    if (text) onTaken();
    res.json({ text });
  });

  router.post('/api/looks/:id/answer', (req, res) => {
    const body = readText(req.body, 'body');
    const session = sessions.get();
    const look = session.looks.find((candidate) => candidate.id === req.params.id);
    if (!look || !body) {
      const error = look ? 'An answer needs text' : `No design question ${req.params.id}`;
      res.status(look ? 400 : 404).json({ error });
      return;
    }
    const answer = { id: createId(), from: 'agent' as const, body, at: new Date().toISOString() };
    const next = { ...look, messages: [...look.messages, answer] };
    sessions.saveLooks(
      session,
      session.looks.map((other) => (other.id === look.id ? next : other)),
    );
    res.json({ success: true });
  });

  // An answer became a comment. The look comes back if that comment is removed before a send.
  router.post('/api/looks/:id/settle', (req, res) => {
    const threadId = readText(req.body, 'threadId');
    const session = sessions.sessionIn(req.query);
    if (!threadId) {
      res.status(400).json({ error: 'Name the comment it became' });
      return;
    }
    sessions.saveLooks(
      session,
      session.looks.map((look) => (look.id === req.params.id ? { ...look, threadId } : look)),
    );
    res.json({ success: true });
  });

  router.delete('/api/looks/:id', (req, res) => {
    const session = sessions.sessionIn(req.query);
    sessions.saveLooks(
      session,
      session.looks.filter((look) => look.id !== req.params.id),
    );
    res.json({ success: true });
  });

  return router;
}
