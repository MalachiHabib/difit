import { Router } from 'express';

import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting.js';
import type { CommentSession, CommentSessions } from '../commentSessions.js';
import type { GitDiffParser } from '../git-diff.js';
import type { ReviewStore } from '../reviewStore.js';
import { parseChanges, patchBetween } from '../snapshot.js';
import {
  buildThreadHistory,
  hunksHolding,
  parseHunks,
  splitPatchByFile,
  type Stop,
  type ThreadHistory,
  threadRange,
} from '../threadHistory.js';

type Options = {
  sessions: CommentSessions;
  store: ReviewStore | undefined;
  repoPath: string;
  parser: GitDiffParser;
};

/** The review's rounds, and what each one changed. */
export function roundRoutes({ sessions, store, repoPath, parser }: Options): Router {
  const router = Router();

  router.get('/api/rounds', (req, res) => {
    const session = sessions.sessionIn(req.query);
    res.json({ rounds: session.rounds });
  });

  // For each comment, where its lines are now and what changed near them, round by round. Worked
  // out from saved copies of the code, never from what the agent says.
  const patchCache = new Map<string, string>();
  const cachedPatch = (from: string, to: string, paths: string[], context: number, now: string) => {
    const key = `${from}:${to}:${context}:${paths.join('\0')}`;
    const cached = patchCache.get(key);
    if (cached !== undefined) return cached;
    const patch = patchBetween(repoPath, from, to, paths, context);
    if (to !== now) patchCache.set(key, patch);
    return patch;
  };

  // Turns patch text for one file into the chunks the diff viewer draws.
  const chunksOf = (patch: string) =>
    patch ? (parser.parseStdinDiff(patch).files[0]?.chunks ?? []) : [];

  function computeHistories(session: CommentSession, now: string) {
    const histories: Record<string, ThreadHistory> = {};
    for (const thread of session.threads) {
      const written = session.threadSnapshots[thread.id];
      const range = threadRange(thread);
      if (!written || !range || thread.filePath === GENERAL_THREAD_PATH) continue;
      const stops: Stop[] = [
        { round: 0, commit: written },
        ...session.rounds
          .filter((round) => round.snapshot && round.sentAt >= thread.createdAt)
          .map((round) => ({ round: round.n, commit: round.snapshot ?? '' })),
        { round: -1, commit: now },
      ];
      histories[thread.id] = buildThreadHistory(range.start, range.end, stops, (from, to) =>
        cachedPatch(from, to, [thread.filePath], 0, now),
      );
    }
    return histories;
  }

  // For each comment: where its lines are now and what changed near them, round by round, with
  // each change as chunks the diff viewer can draw. Worked out from saved copies of the code,
  // never from what the agent says.
  router.get('/api/threads/history', (req, res) => {
    const session = sessions.sessionIn(req.query);
    const now = store?.snapshotNow();
    if (!now) {
      res.json({ threads: {} });
      return;
    }
    const histories = computeHistories(session, now);
    const threads = Object.fromEntries(
      Object.entries(histories).map(([id, history]) => {
        const path = session.threads.find((thread) => thread.id === id)?.filePath ?? '';
        return [
          id,
          {
            ...history,
            segments: history.segments.map((segment) => ({
              ...segment,
              chunks: chunksOf(
                hunksHolding(
                  cachedPatch(segment.from, segment.to, [path], 3, now),
                  parseHunks(segment.patch),
                  path,
                ),
              ),
            })),
          },
        ];
      }),
    );
    res.json({ threads });
  });

  // What a round changed that no comment explains: the hunks of its own diff that sit near none
  // of the comments that took part in it. Often the most telling part of a round.
  router.get('/api/rounds/:n/also', (req, res) => {
    const session = sessions.sessionIn(req.query);
    const n = Number(req.params.n);
    const round = session.rounds.find((r) => r.n === n);
    const now = store?.snapshotNow();
    const to = session.rounds.find((r) => r.n === n + 1)?.snapshot ?? now;
    if (!round?.snapshot || !to || !now) {
      res.status(404).json({ error: `No snapshot for send ${req.params.n}` });
      return;
    }
    const explained = new Set<string>();
    for (const [id, history] of Object.entries(computeHistories(session, now))) {
      const path = session.threads.find((thread) => thread.id === id)?.filePath ?? '';
      for (const segment of history.segments.filter((s) => s.round === n)) {
        for (const hunk of parseHunks(segment.patch)) explained.add(`${path}:${hunk.oldStart}`);
      }
    }
    const files = [...splitPatchByFile(cachedPatch(round.snapshot, to, [], 0, now))].flatMap(
      ([path, patch]) => {
        const unexplained = parseHunks(patch).filter(
          (hunk) => !explained.has(`${path}:${hunk.oldStart}`),
        );
        if (unexplained.length === 0) return [];
        const chunks = chunksOf(
          hunksHolding(cachedPatch(round.snapshot ?? '', to, [path], 3, now), unexplained, path),
        );
        // The changes alone, so the client can cut the chunks down to them.
        const changes = unexplained.map((hunk) => hunk.text).join('\n');
        return chunks.length > 0 ? [{ path, chunks, patch: changes }] : [];
      },
    );
    res.json({ round: n, files });
  });

  // The files and new-side lines that changed in the working tree since a send.
  router.get('/api/rounds/:n/changes', (req, res) => {
    const session = sessions.sessionIn(req.query);
    const round = session.rounds.find((r) => r.n === Number(req.params.n));
    if (!round?.snapshot) {
      res.status(404).json({ error: `No snapshot for send ${req.params.n}` });
      return;
    }
    const now = store?.snapshotNow();
    if (!now) {
      res.status(500).json({ error: 'Could not read the working tree' });
      return;
    }
    res.json({ files: parseChanges(patchBetween(repoPath, round.snapshot, now)) });
  });

  // A round's own diff: what changed between its send and the next one (or now), parsed like
  // the review's diff so the client can show it in the same viewer.
  router.get('/api/rounds/:n/diff', (req, res) => {
    const session = sessions.sessionIn(req.query);
    const round = session.rounds.find((r) => r.n === Number(req.params.n));
    const next = session.rounds.find((r) => r.n === Number(req.params.n) + 1);
    const to = next?.snapshot ?? store?.snapshotNow();
    if (!round?.snapshot || !to) {
      res.status(404).json({ error: `No snapshot for send ${req.params.n}` });
      return;
    }
    const patch = patchBetween(repoPath, round.snapshot, to);
    res.json({ round: round.n, files: patch ? parser.parseStdinDiff(patch).files : [] });
  });

  return router;
}
