import { createHash } from 'node:crypto';

import { Router } from 'express';

import type { CommentImport, DiffCommentThread } from '../../types/diff.js';
import {
  mergeCommentImports,
  mergeCommentThreads,
  normalizeCommentImports,
  serializeCommentImports,
} from '../../utils/commentImports.js';
import { formatHeldSpots } from '../../utils/looks.js';
import { type CommentSessions, commentsText } from '../commentSessions.js';

function parseCommentsPayload(body: unknown): DiffCommentThread[] {
  const threads = (body as { threads?: DiffCommentThread[] } | null)?.threads;
  return Array.isArray(threads) ? threads : [];
}

// Version the client based its push on (omitted by older clients).
function parseBaseVersion(payload: unknown): number | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const value = (payload as { baseVersion?: unknown }).baseVersion;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function parseCommentImportsPayload(body: unknown): CommentImport[] {
  if (typeof body === 'string') {
    return normalizeCommentImports(JSON.parse(body));
  }

  return normalizeCommentImports(body);
}

type Options = {
  sessions: CommentSessions;
  /** What the agent has to do about a commit, as text, or an empty string. */
  readCommitText: () => string;
};

/** The comments: the page writes them, and an agent reads, adds and removes them. */
export function commentRoutes({ sessions, readCommitText }: Options): Router {
  const router = Router();

  router.post('/api/comments', (req, res) => {
    try {
      const selection = sessions.selectionIn(req.query);
      const body: unknown =
        typeof req.body === 'string' ? (JSON.parse(req.body) as unknown) : req.body;
      const nextThreads = parseCommentsPayload(body);
      const baseVersion = parseBaseVersion(body);
      const session = sessions.get(selection);

      // Stale baseVersion means another writer (e.g. an agent) changed comments since the
      // client's last read, so merge rather than overwrite. A matching/absent version replaces.
      const isStale = typeof baseVersion === 'number' && baseVersion !== session.version;
      const resolvedThreads = isStale
        ? mergeCommentThreads(session.threads, nextThreads).threads
        : nextThreads;

      sessions.updateThreads(selection, resolvedThreads);

      res.json({
        success: true,
        merged: isStale,
        version: session.version,
        threads: session.threads,
      });
    } catch (error) {
      console.error('Error parsing comments:', error);
      res.status(400).json({ error: 'Invalid comment data' });
    }
  });

  router.post('/api/comment-imports', (req, res) => {
    try {
      const selection = sessions.selectionIn(req.query);
      const session = sessions.get(selection);
      const commentImports = parseCommentImportsPayload(req.body);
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

  router.delete('/api/comments/:threadId', (req, res) => {
    const selection = sessions.selectionIn(req.query);
    const session = sessions.get(selection);
    const threadId = req.params.threadId;
    const nextThreads = session.threads.filter((thread) => thread.id !== threadId);

    if (nextThreads.length === session.threads.length) {
      res.status(404).json({ error: `Thread not found: ${threadId}` });
      return;
    }

    sessions.updateThreads(selection, nextThreads);

    res.json({
      success: true,
      threadId,
      version: session.version,
    });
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
