import { isReviewer } from '../utils/reviewProtocol.js';

import { WHOLE_REVIEW } from './comments.js';
import type { Look, Round } from './model.js';
import type { SavedReview } from './reviewStore.js';

/** A review as reins saved it before messages named their round. */
export type OldReview = {
  threads: {
    id: string;
    filePath: string;
    position: { side: 'old' | 'new'; line: number | { start: number; end: number } };
    codeSnapshot?: { content: string };
    messages: { id: string; body: string; author?: string; createdAt: string }[];
  }[];
  rounds?: (Omit<Round, 'send'> & { send?: number })[];
  threadSnapshots?: Record<string, string>;
  sends?: number;
  looks?: (Look & { threadId?: string })[];
};

/** Reads a review saved the old way, working out each message's round from the times. */
export function fromOldFormat(old: OldReview): SavedReview {
  const rounds = (old.rounds ?? []).map((round) => ({ ...round, send: round.send ?? round.n }));
  const roundOf = (author: string | undefined, at: string) =>
    isReviewer(author)
      ? rounds.find(({ sentAt }) => sentAt >= at)?.n
      : (rounds.findLast(({ sentAt }) => sentAt <= at)?.n ?? 0);
  return {
    rounds,
    comments: old.threads.map(({ id, filePath, position, codeSnapshot, messages }) => {
      const { side, line } = position;
      const range = typeof line === 'number' ? { start: line, end: line } : line;
      return {
        id,
        on: filePath === WHOLE_REVIEW ? 'review' : { file: filePath, side, ...range },
        code: codeSnapshot?.content,
        snapshot: old.threadSnapshots?.[id],
        messages: messages.map(({ id: messageId, author, body, createdAt }) => ({
          id: messageId,
          author,
          body,
          at: createdAt,
          round: roundOf(author, createdAt),
        })),
      };
    }),
    looks: (old.looks ?? []).map(({ threadId, ...look }) => ({ ...look, commentId: threadId })),
    sends: Math.max(old.sends ?? 0, rounds.at(-1)?.send ?? 0),
  };
}
