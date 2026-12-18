import { useCallback, useEffect, useState } from 'react';

import type { CommentThread, DiffCommentMessage } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';

/** One press of Send to agent. */
export type Round = { n: number; sentAt: string; snapshot?: string };

/** The lines a change touched in one file, on the new side. */
export type FileChange = {
  path: string;
  ranges: { start: number; end: number }[];
  added: number;
  removed: number;
};

/** What changed in the working tree after a send. */
export type RoundChanges = { files: FileChange[]; patch: string };

/**
 * Keeps the review's sends and what changed after the latest one. Reloads the sends when the
 * send count changes, and the changes whenever the diff reloads.
 */
export function useRounds(
  getApiUrl: (path: string) => string,
  sendCount: number | undefined,
  diffVersion: unknown,
) {
  const [rounds, setRounds] = useState<Round[]>([]);
  const [latestChanges, setLatestChanges] = useState<RoundChanges | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(getApiUrl('/api/rounds'))
      .then((response) => (response.ok ? response.json() : { rounds: [] }))
      .then((data: { rounds?: Round[] }) => {
        if (!cancelled) setRounds(data.rounds ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getApiUrl, sendCount]);

  const latest = rounds.at(-1);
  useEffect(() => {
    if (!latest?.snapshot) {
      setLatestChanges(null);
      return;
    }
    let cancelled = false;
    void fetchRoundChanges(getApiUrl, latest.n).then((changes) => {
      if (!cancelled) setLatestChanges(changes);
    });
    return () => {
      cancelled = true;
    };
  }, [getApiUrl, latest?.n, latest?.snapshot, diffVersion]);

  const changesBetween = useCallback(
    (from: number, to?: number) => fetchRoundChanges(getApiUrl, from, to),
    [getApiUrl],
  );

  return { rounds, latest, latestChanges, changesBetween };
}

/** Gets what changed after send `from`, up to send `to` or the working tree now. */
async function fetchRoundChanges(
  getApiUrl: (path: string) => string,
  from: number,
  to?: number,
  path?: string,
): Promise<RoundChanges | null> {
  const url = new URL(getApiUrl(`/api/rounds/${from}/changes`), window.location.href);
  if (to !== undefined) url.searchParams.set('to', String(to));
  if (path) url.searchParams.set('path', path);
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as RoundChanges) : null;
  } catch {
    return null;
  }
}

/** Gets the send a message went out in. If it hasn't been sent yet, returns undefined. */
function roundOf(message: DiffCommentMessage, rounds: Round[]): Round | undefined {
  return rounds.find((round) => round.sentAt >= message.createdAt);
}

/** Gets the reviewer's messages in a thread, with the send each went out in. */
export function reviewerMessages(thread: CommentThread, rounds: Round[]) {
  return thread.messages
    .filter((message) => isReviewer(message.author))
    .map((message) => ({ message, round: roundOf(message, rounds) }));
}

/** Gets the changed ranges in a file that come within `slack` lines of a thread. */
export function changesNear(thread: CommentThread, files: FileChange[], slack = 15) {
  const file = files.find((change) => change.path === thread.file);
  if (!file) return [];
  const [start, end] = Array.isArray(thread.line) ? thread.line : [thread.line, thread.line];
  return file.ranges.filter((range) => range.end >= start - slack && range.start <= end + slack);
}

/** Formats line ranges like "L12–14, L40". */
export function formatRanges(ranges: { start: number; end: number }[]): string {
  return ranges
    .map((range) =>
      range.start === range.end ? `L${range.start}` : `L${range.start}–${range.end}`,
    )
    .join(', ');
}
