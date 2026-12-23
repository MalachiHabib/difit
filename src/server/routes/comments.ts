import { createHash } from 'node:crypto';

import { type Request, type Response, Router } from 'express';

import type { DiffCommentThread } from '../../types/diff.js';
import {
  mergeCommentImports,
  normalizeCommentImports,
  serializeCommentImports,
} from '../../utils/commentImports.js';
import { formatHeldSpots } from '../../utils/looks.js';
import { type CommentSessions, commentsText } from '../commentSessions.js';
import {
  addReply,
  editMessage,
  type NewComment,
  removeMessage,
  removeThread,
  startThread,
} from '../threadEdits.js';

/** Reads the text of a message. If there is none, throws. */
function parseBody(body: unknown): string {
  const text = (body as { body?: unknown } | undefined)?.body;
  if (typeof text !== 'string' || !text.trim()) throw new Error('Expected a comment body');
  return text.trim();
}

type Options = {
  sessions: CommentSessions;
  /** What the agent has to do about a commit, as text, or an empty string. */
  readCommitText: () => string;
};

/** The comments. The page adds and edits them one at a time; an agent adds them in batches, and reads and removes them. */
export function commentRoutes({ sessions, readCommitText }: Options): Router {
  const router = Router();

  /** Saves an edit and answers with every comment, or 404 when it found nothing to change. */
  const save = (req: Request, res: Response, threads: DiffCommentThread[] | null) => {
    const selection = sessions.selectionIn(req.query);
    if (!threads) {
      res.status(404).json({ error: 'No such comment' });
      return;
    }
    sessions.updateThreads(selection, threads);
    const session = sessions.get(selection);
    res.json({ version: session.version, threads: session.threads });
  };

  router.post('/api/comments', (req, res) => {
    try {
      const [comment] = normalizeCommentImports({ ...(req.body as object), type: 'thread' });
      const thread = startThread(comment as NewComment);
      const selection = sessions.selectionIn(req.query);
      sessions.updateThreads(selection, [...sessions.get(selection).threads, thread]);
      const session = sessions.get(selection);
      res.json({ id: thread.id, version: session.version, threads: session.threads });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid comment' });
    }
  });

  router.post('/api/comments/:threadId/messages', (req, res) => {
    try {
      const { threads } = sessions.sessionIn(req.query);
      save(req, res, addReply(threads, req.params.threadId, parseBody(req.body)));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid reply' });
    }
  });

  router.patch('/api/comments/:threadId/messages/:messageId', (req, res) => {
    try {
      const { threadId, messageId } = req.params;
      const { threads } = sessions.sessionIn(req.query);
      save(req, res, editMessage(threads, threadId, messageId, parseBody(req.body)));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid message' });
    }
  });

  router.delete('/api/comments/:threadId/messages/:messageId', (req, res) => {
    const { threadId, messageId } = req.params;
    const { threads } = sessions.sessionIn(req.query);
    save(req, res, removeMessage(threads, threadId, messageId));
  });

  router.delete('/api/comments/:threadId', (req, res) => {
    save(req, res, removeThread(sessions.sessionIn(req.query).threads, req.params.threadId));
  });

  router.post('/api/comment-imports', (req, res) => {
    try {
      const selection = sessions.selectionIn(req.query);
      const session = sessions.get(selection);
      const commentImports = normalizeCommentImports(req.body);
      const importId = createHash('sha256')
        .update(serializeCommentImports(commentImports))
        .digest('hex');
      const merged = mergeCommentImports(session.threads, commentImports);
      const changed = sessions.updateThreads(selection, merged.threads);

      res.json({
        success: true,
        changed,
        count: commentImports.length,
        importId,
        warnings: merged.warnings,
      });
    } catch (error) {
      console.error('Error parsing comment imports:', error);
      res.status(400).json({ error: 'Invalid comment import data' });
    }
  });

  router.get('/api/comments-json', (req, res) => {
    const selection = sessions.selectionIn(req.query);
    const session = sessions.get(selection);
    res.json({
      version: session.version,
      threads: session.threads,
    });
  });

  router.get('/api/comments-output', (req, res) => {
    const selection = sessions.selectionIn(req.query);
    const session = sessions.get(selection);
    res.type('text/plain');

    const held = formatHeldSpots(sessions.openLooks(session));
    res.send([commentsText(session), held, readCommitText()].filter(Boolean).join('\n\n'));
  });

  return router;
}
