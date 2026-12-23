import { useQuery } from '@tanstack/react-query';

import { lookService } from '../api/lookService';
import { useReviewAddress } from '../page/ReviewAddressContext';

/**
 * Loads the code around a place. `name` finds the same function again after its lines moved. Null
 * while it loads; the view is null when it can't be read.
 */
export function useLookView(file: string, line: number, name: string | undefined, version: number) {
  const review = useReviewAddress();
  const { data, isPending } = useQuery({
    queryKey: ['look-around', review, file, line, name, version],
    queryFn: () => lookService.around(review, file, line, name),
    // The same place stays on screen while its newer code loads.
    placeholderData: (previous, query) =>
      query?.queryKey[2] === file && query.queryKey[3] === line ? previous : undefined,
  });
  return isPending ? null : { view: data ?? null };
}
