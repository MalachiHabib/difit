import { useEffect, useState } from 'react';

import type { LookAround } from '../../git/lookAround';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

/** The code around a spot, with the code itself. */
export type LookView = LookAround & { code: string };

/** Loads the code around a place. `name` finds the same function again after its lines moved. */
export function useLookView(file: string, line: number, name: string | undefined, version: number) {
  const reviewUrl = useReviewUrl();
  const key = `${file}:${line}`;
  const [loaded, setLoaded] = useState<{ key: string; view: LookView | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ file, line: String(line), ...(name && { name }) });
    void fetch(reviewUrl(`/api/look-around?${params}`))
      .then((response) => (response.ok ? (response.json() as Promise<LookView>) : null))
      .catch(() => null)
      .then((view) => {
        if (!cancelled) setLoaded({ key, view });
      });
    return () => {
      cancelled = true;
    };
  }, [key, file, line, name, version, reviewUrl]);
  return loaded?.key === key ? loaded : null;
}
