import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { commitService, type CommitStep } from '../api/commitService';
import { useReviewAddress } from '../page/ReviewAddressContext';

/**
 * Keeps where finishing the review is: the commit request and the branch in git. Reads them again
 * when `version` changes. While not `enabled`, it reads nothing.
 */
export function useCommit(enabled: boolean, version: string) {
  const review = useReviewAddress();
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: ['commit', review, version],
    queryFn: () => commitService.get(review),
    enabled,
    placeholderData: keepPreviousData,
  });

  const { mutateAsync, isPending } = useMutation({
    // If the step fails, shows where things stand instead.
    mutationFn: ({ step, message }: { step: CommitStep; message?: string }) =>
      commitService.take(review, step, message).catch(() => commitService.get(review)),
    onSuccess: (state) => client.setQueryData(['commit', review, version], state),
  });
  const act = useCallback(
    async (step: CommitStep, message?: string) => {
      await mutateAsync({ step, message }).catch(() => {});
    },
    [mutateAsync],
  );

  return { state: (enabled && data) || null, isBusy: isPending, act };
}
