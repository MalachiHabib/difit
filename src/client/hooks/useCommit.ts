import { useCallback, useEffect, useState } from 'react';

import type { CommitState } from '../../utils/commitRequest';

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

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void readState('/api/commit').then((next) => {
      if (!cancelled && next) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, version]);

  const act = useCallback(async (step: 'request' | 'approve' | 'push', message?: string) => {
    setIsBusy(true);
    const next =
      (await readState(`/api/commit/${step}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      })) ?? (await readState('/api/commit'));
    if (next) setState(next);
    setIsBusy(false);
  }, []);

  return { state: enabled ? state : null, isBusy, act };
}
