import { useCallback, useState } from 'react';

import type { AskMark } from '../utils/askReview';

const KEY = 'difit.askMarks';

type Marks = Record<string, AskMark>;

function readAll(): Record<string, Marks> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Marks>;
  } catch {
    return {};
  }
}

/**
 * The reviewer's own marks on the asks of one review, kept in this browser: "looks right" or
 * "follow up", by round and comment. The agent never sees or sets them.
 */
export function useAskMarks(reviewKey: string) {
  const [marks, setMarks] = useState<Marks>(() => readAll()[reviewKey] ?? {});
  const setMark = useCallback(
    (round: number, threadId: string, mark: AskMark | null) => {
      setMarks((current) => {
        const next = { ...current };
        if (mark) next[`${round}:${threadId}`] = mark;
        else delete next[`${round}:${threadId}`];
        try {
          localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [reviewKey]: next }));
        } catch {
          // Private mode: the marks last as long as the page.
        }
        return next;
      });
    },
    [reviewKey],
  );
  const markOf = useCallback(
    (round: number, threadId: string): AskMark | undefined => marks[`${round}:${threadId}`],
    [marks],
  );
  return { markOf, setMark };
}
