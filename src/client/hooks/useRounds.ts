import { useEffect, useState } from 'react';

import type { CommentThread, DiffChunk, DiffCommentMessage } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { isReviewer } from '../../utils/reviewProtocol';
import { isAgentStarted } from '../utils/threadTurn';

/** One press of Send to agent, and what came back after it. */
export type Round = {
  n: number;
  sentAt: string;
  snapshot?: string;
  /** The diagram files as they were at the send. */
  diagrams?: { path: string; source: string }[];
  /** When the agent went back to waiting for the next send. */
  doneAt?: string;
};

/** The lines a change touched in one file, on the new side. */
export type FileChange = {
  path: string;
  ranges: { start: number; end: number }[];
  added: number;
  removed: number;
};

/** What changed in the working tree after a send. */
export type RoundChanges = { files: FileChange[]; patch: string };

/** What changed near a comment in one stretch: before it was sent (round 0), or after send n. */
export type ThreadSegment = {
  round: number;
  added: number;
  removed: number;
  /** The changes alone, as patch text. */
  patch: string;
  /** The same changes with a few lines around them, ready for the diff viewer. */
  chunks?: DiffChunk[];
};

/** Where a comment's lines are now, and what changed near them since it was written. */
export type ThreadHistory = {
  start: number;
  end: number;
  segments: ThreadSegment[];
  /** The round whose changes removed every line the comment was on, if any. */
  removedIn?: number;
  /** Where the comment's lines were when each round closed, by round. */
  at: Record<number, { start: number; end: number }>;
};

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Keeps the review's sends and what changed after the latest one. Reloads the sends when the
 * send count or the comments change, and the changes whenever the diff reloads.
 */
export function useRounds(
  getApiUrl: (path: string) => string,
  sendCount: number | undefined,
  diffVersion: unknown,
  commentsKey: unknown,
) {
  const [rounds, setRounds] = useState<Round[]>([]);
  const [latestChanges, setLatestChanges] = useState<RoundChanges | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getJson<{ rounds?: Round[] }>(getApiUrl('/api/rounds'), { rounds: [] }).then((data) => {
      if (!cancelled) setRounds(data.rounds ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [getApiUrl, sendCount, commentsKey]);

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

  return { rounds, latestChanges };
}

/**
 * Keeps each comment's history: where its lines are now and what changed near them, round by
 * round. reins works it out from saved copies of the code; the agent has no say in it.
 */
export function useThreadHistories(
  getApiUrl: (path: string) => string,
  diffVersion: unknown,
  roundCount: number,
  threadCount: number,
) {
  const [histories, setHistories] = useState<Record<string, ThreadHistory>>({});
  useEffect(() => {
    let cancelled = false;
    void getJson<{ threads?: Record<string, ThreadHistory> }>(getApiUrl('/api/threads/history'), {
      threads: {},
    }).then((data) => {
      if (!cancelled) setHistories(data.threads ?? {});
    });
    return () => {
      cancelled = true;
    };
  }, [getApiUrl, diffVersion, roundCount, threadCount]);
  return histories;
}

/** Gets what changed after send `from`, up to send `to` or the working tree now. */
async function fetchRoundChanges(
  getApiUrl: (path: string) => string,
  from: number,
  to?: number,
): Promise<RoundChanges | null> {
  const url = new URL(getApiUrl(`/api/rounds/${from}/changes`), window.location.href);
  if (to !== undefined) url.searchParams.set('to', String(to));
  return getJson<RoundChanges | null>(url.toString(), null);
}

/** Gets the send a reviewer message went out in. If it hasn't been sent yet, returns undefined. */
function sentIn(message: DiffCommentMessage, rounds: Round[]): Round | undefined {
  return rounds.find((round) => round.sentAt >= message.createdAt);
}

/** Gets the round an agent message came back in: the latest send before it, or 0 before any. */
function repliedIn(message: DiffCommentMessage, rounds: Round[]): number {
  return [...rounds].reverse().find((round) => round.sentAt <= message.createdAt)?.n ?? 0;
}

/** One thread's part in a round: what you sent in it, and what the agent said back after. */
export type RoundThread = {
  thread: CommentThread;
  sent: DiffCommentMessage[];
  replies: DiffCommentMessage[];
};

/** What one round holds, worked out from message times and sends. */
export type RoundContent = {
  round: Round;
  /** The next send, which closed this round. Undefined while the round is the latest. */
  next?: Round;
  threads: RoundThread[];
  general: RoundThread[];
  /**
   * Threads the agent started in this round that you sent nothing on in it, the whole change
   * first. Round 1 also has the ones from before it, which were there when you sent.
   */
  fromAgent: CommentThread[];
};

/**
 * Splits the review into rounds. A round is a send: the messages you sent in it, and the agent's
 * replies that came back before the next send. Messages not sent yet are the drafts.
 */
export function splitRounds(threads: CommentThread[], rounds: Round[]) {
  const contents: RoundContent[] = rounds.map((round, index) => ({
    round,
    next: rounds[index + 1],
    threads: [],
    general: [],
    fromAgent: [],
  }));
  const drafts: RoundThread[] = [];
  for (const thread of threads) {
    const parts = new Map<number, RoundThread>();
    const part = (n: number) => {
      let existing = parts.get(n);
      if (!existing) {
        existing = { thread, sent: [], replies: [] };
        parts.set(n, existing);
      }
      return existing;
    };
    for (const message of thread.messages) {
      if (isReviewer(message.author)) part(sentIn(message, rounds)?.n ?? -1).sent.push(message);
      else part(repliedIn(message, rounds)).replies.push(message);
    }
    const root = thread.messages[0];
    if (root && isAgentStarted(thread)) {
      const n = repliedIn(root, rounds) || rounds[0]?.n;
      const opened = contents.find((c) => c.round.n === n);
      if (opened && !parts.get(opened.round.n)?.sent.length) {
        opened.fromAgent.push(thread);
      }
    }
    for (const [n, value] of parts) {
      if (n === -1) {
        drafts.push(value);
        continue;
      }
      const content = contents.find((c) => c.round.n === n);
      if (!content) continue;
      (thread.file === GENERAL_THREAD_PATH ? content.general : content.threads).push(value);
    }
  }
  const isLine = (thread: CommentThread) => Number(thread.file !== GENERAL_THREAD_PATH);
  for (const { fromAgent } of contents) fromAgent.sort((a, b) => isLine(a) - isLine(b));
  return { contents, drafts };
}

/** The diagram source as it was when a round closed, or as it is now for the latest round. */
export function diagramsAfter(content: RoundContent, current: string | undefined) {
  if (!content.next) return current;
  return content.next.diagrams?.map((diagram) => diagram.source).join('\n');
}

/** The diagram source as it was at the send that opened a round. */
export function diagramsAt(round: Round) {
  return round.diagrams?.map((diagram) => diagram.source).join('\n');
}

/** One file's changes in a round that no comment explains: chunks with context, and the changes alone. */
export type AlsoChangedFile = { path: string; chunks: DiffChunk[]; patch?: string };

/** What a round changed that none of its comments explains, by file, as diff chunks. */
export function useAlsoChanged(
  getApiUrl: (path: string) => string,
  n: number | null,
  diffVersion: unknown,
) {
  const [files, setFiles] = useState<{ n: number; files: AlsoChangedFile[] }>();
  useEffect(() => {
    if (n === null) return;
    let cancelled = false;
    void getJson<{ files?: AlsoChangedFile[] }>(getApiUrl(`/api/rounds/${n}/also`), {
      files: [],
    }).then((data) => {
      if (!cancelled) setFiles({ n, files: data.files ?? [] });
    });
    return () => {
      cancelled = true;
    };
  }, [getApiUrl, n, diffVersion]);
  return files && files.n === n ? files.files : null;
}
