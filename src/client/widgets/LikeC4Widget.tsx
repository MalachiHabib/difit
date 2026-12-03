import { LikeC4ModelProvider, ReactLikeC4 } from '@likec4/diagram';
import { fromSource } from '@likec4/language-services/browser';
import { useEffect, useState } from 'react';

import { getResolvedTheme, type ResolvedTheme } from '../utils/appearanceTheme';

import type { WidgetProps } from './registry';

type Layouted = Awaited<ReturnType<Awaited<ReturnType<typeof fromSource>>['layoutedModel']>>;

type ViewOption = { id: string; title: string };

type Parsed = { model: Layouted; views: ViewOption[]; viewId: string } | { errors: string[] };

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
    const views = [...model.views()].map((view) => ({ id: view.id, title: view.title ?? view.id }));
    const first = views.find((view) => view.id === 'index') ?? views[0];
    if (!first) return { errors: ['The model has no views.'] };
    return { model, views, viewId: first.id };
  } finally {
    await likec4.dispose();
  }
}

/** Follows difit's light or dark theme as it changes. */
function useResolvedTheme(): ResolvedTheme {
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

/** Renders a LikeC4 model's views as an interactive diagram, starting at the `index` view. If the model has more than one view, shows a button per view. */
export default function LikeC4Widget({ source, fullscreen }: WidgetProps) {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const theme = useResolvedTheme();

  useEffect(() => {
    let cancelled = false;
    setParsed(null);
    void parse(source)
      .catch((error: unknown) => ({
        errors: [error instanceof Error ? error.message : String(error)],
      }))
      .then((result) => {
        if (cancelled) return;
        setParsed(result);
        setViewId('viewId' in result ? result.viewId : null);
      });
    return () => {
      cancelled = true;
    };
  }, [source]);

  if (!parsed) {
    return <div className="p-4 text-sm text-github-text-secondary">Laying out diagram…</div>;
  }
  if ('errors' in parsed) {
    return (
      <div className="space-y-1 p-4 text-sm text-github-danger">
        {parsed.errors.map((error) => (
          <div key={error}>{error}</div>
        ))}
      </div>
    );
  }

  const activeViewId = viewId ?? parsed.viewId;

  return (
    <div className={`flex flex-col ${fullscreen ? 'h-full' : 'h-[60vh]'}`}>
      {parsed.views.length > 1 && (
        <div
          role="group"
          aria-label="Views"
          className="flex flex-wrap gap-1 border-b border-github-border px-4 py-2"
        >
          {parsed.views.map((view) => (
            <button
              key={view.id}
              type="button"
              aria-pressed={view.id === activeViewId}
              onClick={() => setViewId(view.id)}
              className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                view.id === activeViewId
                  ? 'bg-github-bg-tertiary text-github-text-primary'
                  : 'text-github-text-secondary hover:text-github-text-primary'
              }`}
            >
              {view.title}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1">
        <LikeC4ModelProvider likec4model={parsed.model}>
          <ReactLikeC4
            viewId={activeViewId}
            colorScheme={theme}
            background="transparent"
            controls
            showNavigationButtons
            enableElementDetails
            enableRelationshipDetails
            enableDynamicViewWalkthrough
            onNavigateTo={setViewId}
            style={{ width: '100%', height: '100%' }}
          />
        </LikeC4ModelProvider>
      </div>
    </div>
  );
}
