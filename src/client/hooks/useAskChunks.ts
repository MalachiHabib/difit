import { useEffect, useState } from 'react';

import type { DiffChunk } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { useReviewUrl } from '../contexts/ReviewUrlContext';
import { askPlace, contextChunk, focusChunks, type Ask } from '../utils/askReview';
import { blobPath } from '../utils/blobPath';

import type { RoundContent, ThreadHistory } from './useRounds';

/** The code for an ask: the round's change near it, or its lines as they stood. */
export function useAskChunks(ask: Ask, content: RoundContent, history: ThreadHistory | undefined) {
  const reviewUrl = useReviewUrl();
  const n = content.round.n;
  const file = ask.part.thread.file;
  const place = askPlace(file, history, n);
  const segment = history?.segments.find((s) => s.round === n);
  const [standing, setStanding] = useState<DiffChunk[] | null>(null);
  const needsText =
    ask.outcome === 'unchanged' || (ask.outcome === 'silent' && file !== GENERAL_THREAD_PATH);
  const ref = content.next?.snapshot ?? 'working';
  const start = place.range?.start;
  const end = place.range?.end;
  useEffect(() => {
    if (!needsText || start === undefined || end === undefined) return;
    let cancelled = false;
    void fetch(reviewUrl(blobPath(file, ref)))
      .then((response) => (response.ok ? response.text() : null))
      .then((text) => {
        if (!cancelled && text !== null) setStanding([contextChunk(text, { start, end })]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [needsText, file, ref, start, end, reviewUrl]);
  if (segment?.chunks && segment.chunks.length > 0) {
    return { chunks: focusChunks(segment.chunks, segment.patch), place };
  }
  return { chunks: needsText ? standing : null, place };
}
