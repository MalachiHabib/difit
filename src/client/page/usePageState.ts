import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import type { PageState } from '../../types/reviews';
import { createId } from '../../utils/createId';

const POLL_MS = 2000;
const PAGE_ID = createId();

type Value = {
  /** Null until the server has answered. */
  state: PageState | null;
  /** Asks now rather than at the next turn, for right after you changed something. */
  refresh: () => Promise<void>;
};

const PageStateContext = createContext<Value>({ state: null, refresh: async () => {} });
export const PageStateProvider = PageStateContext.Provider;
export const usePageState = () => useContext(PageStateContext);

/**
 * Asks the server every two seconds what's open and whether anything on review `reviewId` changed.
 * Everything on the page that can change by itself hangs off this one request.
 */
export function usePolledPageState(reviewId: string | undefined): Value {
  const [state, setState] = useState<PageState | null>(null);
  const shown = useRef('');
  const wanted = useRef(reviewId);
  wanted.current = reviewId;

  const refresh = useCallback(async () => {
    const query = new URLSearchParams({ page: PAGE_ID, ...(reviewId && { review: reviewId }) });
    try {
      const text = await (await fetch(`/api/state?${query}`)).text();
      // Drawn again only when something is different, and never with another review's answer.
      if (text === shown.current || wanted.current !== reviewId) return;
      setState(JSON.parse(text) as PageState);
      shown.current = text;
    } catch {
      // The server is gone. The next turn finds it again when it's back.
    }
  }, [reviewId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // Lets a review that ends with its page know that the page is gone.
  useEffect(() => {
    const leave = () => navigator.sendBeacon(`/api/pages/${PAGE_ID}/leave`);
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  return { state, refresh };
}
