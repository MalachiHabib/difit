import { useEffect, useState } from 'react';

import type { Round } from '../../review/model';
import type { FileChange } from '../../types/diff';
import { useReviewUrl } from '../contexts/ReviewUrlContext';
import type { AlsoChangedFile, ThreadHistory } from '../utils/rounds';

/** What changed in the working tree after a send. */
export type RoundChanges = { files: FileChange[] };

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** What the agent changed after the latest round went out. Loads again whenever the diff does. */
export function useLatestChanges(rounds: Round[], diffVersion: unknown) {
  const reviewUrl = useReviewUrl();
  const [latestChanges, setLatestChanges] = useState<RoundChanges | null>(null);
  const latest = rounds.at(-1);
  const n = latest?.snapshot ? latest.n : null;
  useEffect(() => {
    if (n === null) {
      setLatestChanges(null);
      return;
    }
    let cancelled = false;
    void getJson<RoundChanges | null>(reviewUrl(`/api/rounds/${n}/changes`), null).then(
      (changes) => {
        if (!cancelled) setLatestChanges(changes);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reviewUrl, n, diffVersion]);
  return latestChanges;
}

/**
 * Keeps each comment's history: where its lines are now and what changed near them, round by
 * round. reins works it out from saved copies of the code; the agent has no say in it.
 */
export function useThreadHistories(diffVersion: unknown, roundCount: number, threadCount: number) {
  const reviewUrl = useReviewUrl();
  const [histories, setHistories] = useState<Record<string, ThreadHistory>>({});
  useEffect(() => {
    let cancelled = false;
    void getJson<Record<string, ThreadHistory>>(reviewUrl('/api/rounds/histories'), {}).then(
      (data) => {
        if (!cancelled) setHistories(data);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reviewUrl, diffVersion, roundCount, threadCount]);
  return histories;
}

/** What a round changed that none of its comments explains, by file, as diff chunks. */
export function useAlsoChanged(n: number | null, diffVersion: unknown) {
  const reviewUrl = useReviewUrl();
  const [files, setFiles] = useState<{ n: number; files: AlsoChangedFile[] }>();
  useEffect(() => {
    if (n === null) return;
    let cancelled = false;
    void getJson<{ files?: AlsoChangedFile[] }>(reviewUrl(`/api/rounds/${n}/also`), {
      files: [],
    }).then((data) => {
      if (!cancelled) setFiles({ n, files: data.files ?? [] });
    });
    return () => {
      cancelled = true;
    };
  }, [reviewUrl, n, diffVersion]);
  return files && files.n === n ? files.files : null;
}
