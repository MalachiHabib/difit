import { useCallback, useEffect, useRef, useState } from 'react';

import type { DiffResponse } from '../../types/diff';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

/** Loads the review's diff. The version goes up on every load, so what's worked out from an older diff can be told apart. */
export function useDiffData(codeVersion: number | undefined) {
  const reviewUrl = useReviewUrl();
  const [rawDiffData, setDiffData] = useState<DiffResponse | null>(null);
  const [diffDataVersion, setDiffDataVersion] = useState(0);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const diffRequestIdRef = useRef(0);
  const activeDiffAbortControllerRef = useRef<AbortController | null>(null);

  const fetchDiffData = useCallback(async () => {
    const requestId = diffRequestIdRef.current + 1;
    diffRequestIdRef.current = requestId;
    activeDiffAbortControllerRef.current?.abort();
    const controller = new AbortController();
    activeDiffAbortControllerRef.current = controller;
    try {
      const params = new URLSearchParams({
        ignoreWhitespace: String(ignoreWhitespace),
      });
      const response = await fetch(reviewUrl(`/api/diff?${params}`), {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Failed to fetch diff data');
      const data = (await response.json()) as DiffResponse;
      if (diffRequestIdRef.current !== requestId) {
        return;
      }
      setDiffData(data);
      setError(null);
      setDiffDataVersion((prev) => prev + 1);
      if (data.title) document.title = data.title;
      else if (data.branch) document.title = `${data.branch} · reins`;
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError') {
        return;
      }
      if (diffRequestIdRef.current !== requestId) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      if (activeDiffAbortControllerRef.current === controller) {
        activeDiffAbortControllerRef.current = null;
      }
      if (diffRequestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [ignoreWhitespace, reviewUrl]);

  useEffect(() => {
    void fetchDiffData();
  }, [fetchDiffData]);

  // The page always shows the code as it is now. Only a comment being written holds it back.
  const isOutOfDate =
    rawDiffData !== null &&
    codeVersion !== undefined &&
    codeVersion > (rawDiffData.codeVersion ?? 0);
  useEffect(() => {
    if (!isOutOfDate) return;
    const load = () => {
      const isLoading = activeDiffAbortControllerRef.current !== null;
      if (!isLoading && !document.querySelector('form[data-empty="false"]')) void fetchDiffData();
    };
    load();
    const timer = setInterval(load, 1000);
    return () => clearInterval(timer);
  }, [isOutOfDate, fetchDiffData]);

  useEffect(() => {
    return () => {
      activeDiffAbortControllerRef.current?.abort();
    };
  }, []);

  return {
    rawDiffData,
    setDiffData,
    diffDataVersion,
    fetchDiffData,
    ignoreWhitespace,
    setIgnoreWhitespace,
    loading,
    error,
  };
}
