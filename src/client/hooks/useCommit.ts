import { useCallback, useEffect, useState } from 'react';

import type { CommitState } from '../../review/commitRequest';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

async function readState(path: string, init?: RequestInit): Promise<CommitState | null> {
  try {
    const response = await fetch(path, init);
    return response.ok ? ((await response.json()) as CommitState) : null;
  } catch {
    return null;
  }
}

/**
 * Keeps where finishing the review is: the commit request and the branch in git. Reads them again
 * when `version` changes. While not `enabled`, it reads nothing.
 */
export function useCommit(enabled: boolean, version: string) {
  const [state, setState] = useState<CommitState | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const reviewUrl = useReviewUrl();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void readState(reviewUrl('/api/commit')).then((next) => {
      if (!cancelled && next) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, version, reviewUrl]);

  const act = useCallback(
    async (step: 'request' | 'approve' | 'push', message?: string) => {
      setIsBusy(true);
      const next =
        (await readState(reviewUrl(`/api/commit/${step}`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message }),
        })) ?? (await readState(reviewUrl('/api/commit')));
      if (next) setState(next);
      setIsBusy(false);
    },
    [reviewUrl],
  );

  return { state: enabled ? state : null, isBusy, act };
}
