import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';

import type { PageState } from '../../types/reviews';
import { createId } from '../../utils/createId';
import { stateService } from '../api/stateService';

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
  const { data, refetch } = useQuery({
    queryKey: ['state', reviewId],
    queryFn: () => stateService.get(PAGE_ID, reviewId),
    refetchInterval: POLL_MS,
    // A tab in the background still counts as open.
    refetchIntervalInBackground: true,
    // The last answer stays until the next review's arrives, and none is kept for later.
    placeholderData: keepPreviousData,
    gcTime: 0,
    // The next turn is the retry. A server that's gone isn't worth a message every two seconds.
    retry: false,
    meta: { isQuiet: true },
  });

  const refresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  // Lets a review that ends with its page know that the page is gone.
  useEffect(() => {
    const leave = () => stateService.leave(PAGE_ID);
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  return useMemo(() => ({ state: data ?? null, refresh }), [data, refresh]);
}
