import { useCallback, useState } from 'react';

import type { AskMark } from '../utils/askReview';

const MARKS_KEY = 'reins.askMarks';
const COMMENTS_KEY = 'reins.askComments';

function readAll<T extends string>(key: string): Record<string, Record<string, T>> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, Record<string, T>>;
  } catch {
    return {};
  }
}

/** Keeps a map of one review's own values in this browser. Setting null removes an entry. */
function useReviewMap<T extends string>(key: string, reviewKey: string) {
  const [map, setMap] = useState<Record<string, T>>(() => readAll<T>(key)[reviewKey] ?? {});
  const set = useCallback(
    (name: string, value: T | null) => {
      setMap((current) => {
        const next = { ...current };
        if (value) next[name] = value;
        else delete next[name];
        try {
          localStorage.setItem(key, JSON.stringify({ ...readAll(key), [reviewKey]: next }));
        } catch {
          // Private mode: it lasts as long as the page.
        }
        return next;
      });
    },
    [key, reviewKey],
  );
  return [map, set] as const;
}

const askKey = (round: number, threadId: string) => `${round}:${threadId}`;

/**
 * What the reviewer did on the asks of one review, by round and comment, kept in this browser:
 * their marks, "looks right" or "follow up", and the line comments they wrote from an ask's file.
 * The agent never sees or sets them.
 */
export function useAskMarks(reviewKey: string) {
  const [marks, putMark] = useReviewMap<AskMark>(MARKS_KEY, reviewKey);
  const [asks, putAsk] = useReviewMap<string>(COMMENTS_KEY, reviewKey);
  const setMark = useCallback(
    (round: number, threadId: string, mark: AskMark | null) =>
      putMark(askKey(round, threadId), mark),
    [putMark],
  );
  const markOf = (round: number, threadId: string): AskMark | undefined =>
    marks[askKey(round, threadId)];
  /** Records that a comment was written from an ask's file, so it's a follow-up on the ask. */
  const linkComment = useCallback(
    (commentId: string, round: number, threadId: string) =>
      putAsk(commentId, askKey(round, threadId)),
    [putAsk],
  );
  const isLinked = (commentId: string, round: number, threadId: string) =>
    asks[commentId] === askKey(round, threadId);
  return { markOf, setMark, linkComment, isLinked };
}
