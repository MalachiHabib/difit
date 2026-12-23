import { WHOLE_REVIEW } from '../../review/comments';
import type { Message, Round } from '../../review/model';
import type { DiffChunk } from '../../types/diff';
import { isReviewer } from '../../utils/reviewProtocol';
import type { CommentThread } from '../types';
import { isAgentStarted } from '../comments/threadTurn';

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

/** One file's changes in a round that no comment explains: chunks with context, and the changes alone. */
export type AlsoChangedFile = { path: string; chunks: DiffChunk[]; patch?: string };

/** One thread's part in a round: what you sent in it, and what the agent said back after. */
export type RoundThread = {
  thread: CommentThread;
  sent: Message[];
  replies: Message[];
};

/** What one round holds. */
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

/** Where messages that haven't gone out yet are kept while splitting. */
const UNSENT = -1;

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

/** The diagram source as it was when a round closed, or as it is now for the latest round. */
export function diagramsAfter(content: RoundContent, current: string | undefined) {
  if (!content.next) return current;
  return content.next.diagrams?.map((diagram) => diagram.source).join('\n');
}

/** The diagram source as it was at the send that opened a round. */
export function diagramsAt(round: Round) {
  return round.diagrams?.map((diagram) => diagram.source).join('\n');
}
