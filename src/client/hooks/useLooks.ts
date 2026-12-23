import { useCallback, useEffect, useState } from 'react';

import type { Look, LookAround, LookSpot } from '../../types/look';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

/** The code around a spot, with the code itself. */
export type LookView = LookAround & { code: string };

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** Keeps the review's design conversations. Reads them again when `version` changes. */
export function useLooks(urlFor: (path: string) => string, version: unknown) {
  const [looks, setLooks] = useState<Look[]>([]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(urlFor('/api/looks'));
      const data = (await response.json()) as { looks?: Look[] };
      if (response.ok && Array.isArray(data.looks)) setLooks(data.looks);
    } catch {
      // The server is gone; the page already says so.
    }
  }, [urlFor]);

  useEffect(() => {
    void load();
  }, [load, version]);

  /** Asks about a spot, or asks more in a look that's already open. Gives the look, or null if it didn't go out. */
  const ask = useCallback(
    async (
      question: LookSpot & { id?: string; viewing?: string; body: string },
    ): Promise<Look | null> => {
      try {
        const response = await fetch(urlFor('/api/looks'), json(question));
        if (!response.ok) return null;
        const { look } = (await response.json()) as { look: Look };
        setLooks((known) => [...known.filter((other) => other.id !== look.id), look]);
        return look;
      } catch {
        return null;
      }
    },
    [urlFor],
  );

  const settle = useCallback(
    async (id: string, threadId: string) => {
      setLooks((known) => known.map((look) => (look.id === id ? { ...look, threadId } : look)));
      await fetch(urlFor(`/api/looks/${id}/settle`), json({ threadId })).catch(() => {});
    },
    [urlFor],
  );

  const drop = useCallback(
    async (id: string) => {
      setLooks((known) => known.filter((look) => look.id !== id));
      await fetch(urlFor(`/api/looks/${id}`), { method: 'DELETE' }).catch(() => {});
    },
    [urlFor],
  );

  return { looks, ask, settle, drop };
}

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
