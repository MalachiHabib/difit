import { WHOLE_REVIEW } from '../../review/comments';
import type { Message, Round } from '../../review/model';
import type { DiffChunk } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';
import type { CommentThread } from '../types';
import { isAgentStarted } from '../comments/threadTurn';

export type ThreadSegment = {
  round: number;
  added: number;
  removed: number;
  patch: string;
  chunks?: DiffChunk[];
};

export type ThreadHistory = {
  start: number;
  end: number;
  segments: ThreadSegment[];
  removedIn?: number;
  at: Record<number, { start: number; end: number }>;
};

export type AlsoChangedFile = { path: string; chunks: DiffChunk[]; patch?: string };

export type RoundThread = {
  thread: CommentThread;
  sent: Message[];
  replies: Message[];
};

export type RoundContent = {
  round: Round;
  next?: Round;
  threads: RoundThread[];
  general: RoundThread[];
  fromAgent: CommentThread[];
};

const UNSENT = -1;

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
      if (isReviewer(message.author)) part(message.round ?? UNSENT).sent.push(message);
      else part(message.round ?? 0).replies.push(message);
    }
    const root = thread.messages[0];
    if (root && isAgentStarted(thread)) {
      const n = root.round || rounds[0]?.n;
      const opened = contents.find((c) => c.round.n === n);
      if (opened && !parts.get(opened.round.n)?.sent.length) {
        opened.fromAgent.push(thread);
      }
    }
    for (const [n, value] of parts) {
      if (n === UNSENT) {
        drafts.push(value);
        continue;
      }
      const content = contents.find((c) => c.round.n === n);
      if (!content) continue;
      (thread.file === WHOLE_REVIEW ? content.general : content.threads).push(value);
    }
  }
  const isLine = (thread: CommentThread) => Number(thread.file !== WHOLE_REVIEW);
  for (const { fromAgent } of contents) fromAgent.sort((a, b) => isLine(a) - isLine(b));
  return { contents, drafts };
}

export function diagramsAfter(content: RoundContent, current: string | undefined) {
  if (!content.next) return current;
  return content.next.diagrams?.map((diagram) => diagram.source).join('\n');
}

export function diagramsAt(round: Round) {
  return round.diagrams?.map((diagram) => diagram.source).join('\n');
}
