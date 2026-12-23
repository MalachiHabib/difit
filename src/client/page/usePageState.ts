import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';

import type { PageState } from '../../types/reviews';
import { createId } from '../../utils/createId';
import { stateService } from '../api/stateService';

const POLL_MS = 2000;
const PAGE_ID = createId();

type Value = {
  state: PageState | null;
  refresh: () => Promise<void>;
};

const PageStateContext = createContext<Value>({ state: null, refresh: async () => {} });
export const PageStateProvider = PageStateContext.Provider;
export const usePageState = () => useContext(PageStateContext);

export function usePolledPageState(reviewId: string | undefined): Value {
  const { data, refetch } = useQuery({
    queryKey: ['state', reviewId],
    queryFn: () => stateService.get(PAGE_ID, reviewId),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    placeholderData: keepPreviousData,
    gcTime: 0,
    retry: false,
    meta: { isQuiet: true },
  });

  const refresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  useEffect(() => {
    const leave = () => stateService.leave(PAGE_ID);
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  return useMemo(() => ({ state: data ?? null, refresh }), [data, refresh]);
}
