import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { DiffResponse } from '../../types/diff';
import { diffService } from '../api/diffService';
import { useReviewAddress } from '../page/ReviewAddressContext';

type LoadedDiff = { diff: DiffResponse; load: number };

let loads = 0;

export function useDiffData(codeVersion: number | undefined) {
  const review = useReviewAddress();
  const cache = useQueryClient();
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);
  const queryKey = useMemo(() => ['diff', ignoreWhitespace], [ignoreWhitespace]);
  const { data, error, isPending, refetch } = useQuery({
    queryKey,
    queryFn: async ({ signal }): Promise<LoadedDiff> => {
      const diff = await diffService.get(review, ignoreWhitespace, signal);
      loads += 1;
      return { diff, load: loads };
    },
    placeholderData: keepPreviousData,
    structuralSharing: false,
  });
  const rawDiffData = data?.diff ?? null;

  const setDiffData = useCallback(
    (update: (previous: DiffResponse | null) => DiffResponse | null) =>
      cache.setQueryData<LoadedDiff>(queryKey, (loaded) => {
        const diff = update(loaded?.diff ?? null);
        return loaded && diff ? { ...loaded, diff } : loaded;
      }),
    [cache, queryKey],
  );

  const name = rawDiffData?.title || (rawDiffData?.branch && `${rawDiffData.branch} · reins`);
  useEffect(() => {
    if (name) document.title = name;
  }, [name]);

  const isOutOfDate =
    rawDiffData !== null &&
    codeVersion !== undefined &&
    codeVersion > (rawDiffData.codeVersion ?? 0);
  useEffect(() => {
    if (!isOutOfDate) return;
    const load = () => {
      if (!document.querySelector('form[data-empty="false"]')) {
        void refetch({ cancelRefetch: false });
      }
    };
    load();
    const timer = setInterval(load, 1000);
    return () => clearInterval(timer);
  }, [isOutOfDate, refetch]);

  return {
    rawDiffData,
    setDiffData,
    diffDataVersion: data?.load ?? 0,
    fetchDiffData: refetch,
    ignoreWhitespace,
    setIgnoreWhitespace,
    loading: isPending,
    error: error?.message ?? null,
  };
}
