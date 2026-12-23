import { fromSource } from '@likec4/language-services/browser';
import { useEffect, useState } from 'react';

import { getResolvedTheme, type ResolvedTheme } from '../settings/appearanceTheme';

type Layouted = Awaited<ReturnType<Awaited<ReturnType<typeof fromSource>>['layoutedModel']>>;

type ViewOption = { id: string; title: string };

export type Parsed =
  | { model: Layouted; views: ViewOption[]; viewId: string }
  | { errors: string[] };

/** Parses LikeC4 text and lays out its views. If the text has errors or no views, returns the messages. */
async function parse(source: string): Promise<Parsed> {
  const likec4 = await fromSource(source);
  try {
    if (likec4.hasErrors()) {
      return {
        errors: likec4.getErrors().map((error) => `Line ${error.line + 1}: ${error.message}`),
      };
    }
    const model = await likec4.layoutedModel();
    const views = [...model.views()].map((view) => ({
      id: view.id,
      title: view.title ?? view.id,
    }));
    const first = views.find((view) => view.id === 'index') ?? views[0];
    if (!first) return { errors: ['The model has no views.'] };
    return { model, views, viewId: first.id };
  } finally {
    await likec4.dispose();
  }
}

// One parse per source, shared by every place that draws it.
const parses = new Map<string, Promise<Parsed>>();

function parseOnce(source: string): Promise<Parsed> {
  const known = parses.get(source);
  if (known) return known;
  const parsed = parse(source).catch((error: unknown) => ({
    errors: [error instanceof Error ? error.message : String(error)],
  }));
  parses.set(source, parsed);
  return parsed;
}

/**
 * Lays out LikeC4 text. While a new source is laid out, `parsed` is still the last one and
 * `isCurrent` is false, so a caller can keep drawing it. It's null until the first is ready.
 */
export function useLikeC4Model(source: string) {
  const [latest, setLatest] = useState<{ source: string; parsed: Parsed } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void parseOnce(source).then((parsed) => !cancelled && setLatest({ source, parsed }));
    return () => {
      cancelled = true;
    };
  }, [source]);
  return { parsed: latest?.parsed ?? null, isCurrent: latest?.source === source };
}

/** Follows reins' light or dark theme as it changes. */
export function useResolvedTheme(): ResolvedTheme {
  const [theme, setTheme] = useState(getResolvedTheme);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(getResolvedTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  return theme;
}
