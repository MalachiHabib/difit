import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';

import type { Round } from '../../review/model';
import { roundService } from '../api/roundService';
import { useReviewAddress } from '../page/ReviewAddressContext';
import type { AlsoChangedFile, ThreadHistory } from './rounds';

const NO_HISTORIES: Record<string, ThreadHistory> = {};
const NO_FILES: AlsoChangedFile[] = [];

export const roundDiffQuery = (review: string, n: number) =>
  queryOptions({
    queryKey: ['round-diff', review, n],
    queryFn: () => roundService.diff(review, n),
    staleTime: 0,
    gcTime: 0,
  });

export function useLatestChanges(rounds: Round[], diffVersion: unknown) {
  const review = useReviewAddress();
  const latest = rounds.at(-1);
  const n = latest?.snapshot ? latest.n : null;
  const { data } = useQuery({
    queryKey: ['round-changes', review, n, diffVersion],
    queryFn: () => roundService.changes(review, n ?? 0),
    enabled: n !== null,
    placeholderData: keepPreviousData,
  });
  return (n !== null && data) || null;
}

export function useThreadHistories(diffVersion: unknown, roundCount: number, threadCount: number) {
  const review = useReviewAddress();
  const { data = NO_HISTORIES } = useQuery({
    queryKey: ['histories', review, diffVersion, roundCount, threadCount],
    queryFn: () => roundService.histories(review),
    placeholderData: keepPreviousData,
  });
  return data;
}

export function useAlsoChanged(n: number | null, diffVersion: unknown) {
  const review = useReviewAddress();
  const { data, isError } = useQuery({
    queryKey: ['also-changed', review, n, diffVersion],
    queryFn: () => roundService.alsoChanged(review, n ?? 0),
    enabled: n !== null,
    placeholderData: (previous, query) => (query?.queryKey[2] === n ? previous : undefined),
  });
  if (n === null || (!data && !isError)) return null;
  return data?.files ?? NO_FILES;
}
