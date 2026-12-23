import type { RoundContent, ThreadHistory } from './rounds';
import { WHOLE_REVIEW } from '../../review/comments';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { fileTextQuery } from '../api/fileService';
import { useReviewAddress } from '../page/ReviewAddressContext';
import { askPlace, contextChunk, focusChunks, type Ask } from './askReview';

/** The code for an ask: the round's change near it, or its lines as they stood. */
export function useAskChunks(ask: Ask, content: RoundContent, history: ThreadHistory | undefined) {
  const review = useReviewAddress();
  const n = content.round.n;
  const file = ask.part.thread.file;
  const place = askPlace(file, history, n);
  const segment = history?.segments.find((s) => s.round === n);
  const needsText =
    ask.outcome === 'unchanged' || (ask.outcome === 'silent' && file !== WHOLE_REVIEW);
  const ref = content.next?.snapshot ?? 'working';
  const start = place.range?.start;
  const end = place.range?.end;
  const { data: text } = useQuery({
    ...fileTextQuery(review, file, ref),
    enabled: needsText && start !== undefined,
    // The same file stays on screen while another copy of it loads.
    placeholderData: (previous, query) => (query?.queryKey[2] === file ? previous : undefined),
  });
  const standing = useMemo(
    () =>
      !needsText || text === undefined || start === undefined || end === undefined
        ? null
        : [contextChunk(text, { start, end })],
    [needsText, text, start, end],
  );
  if (segment?.chunks && segment.chunks.length > 0) {
    return { chunks: focusChunks(segment.chunks, segment.patch), place };
  }
  return { chunks: standing, place };
}
