import { LikeC4ModelProvider, ReactLikeC4 } from '@likec4/diagram';
import { useState } from 'react';

import { CommentForm } from '../components/comments/CommentForm';

import { useLikeC4Model, useResolvedTheme } from './likec4';
import { describeSubject, findSourceLine, type DiagramSubject } from './likec4SourceLine';
import type { WidgetProps } from './registry';

/** Renders a LikeC4 model's views as an interactive diagram, starting at the `index` view. If the model has more than one view, shows a button per view. If comments are on, clicking a box or line opens a comment form instead of LikeC4's details dialogs. */
export default function LikeC4Widget({ source, onComment }: WidgetProps) {
  const { parsed, isCurrent } = useLikeC4Model(source);
  // The view picked in this version of the source. Another version starts at its first view.
  const [picked, setPicked] = useState<{ source: string; viewId: string } | null>(null);
  const [subject, setSubject] = useState<DiagramSubject | null>(null);
  const theme = useResolvedTheme();

  if (!parsed || !isCurrent) {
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

  const activeViewId = picked?.source === source ? picked.viewId : parsed.viewId;
  const showView = (id: string) => {
    setSubject(null);
    setPicked({ source, viewId: id });
  };
  const subjectLine = subject && findSourceLine(source, subject);

  return (
    <div className="flex h-full flex-col">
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
              onClick={() => showView(view.id)}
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
      {/* LikeC4 sets z-indexes up to about 1000 on its panels, so isolate keeps them below reins' overlays. */}
      <div className="relative isolate min-h-0 flex-1">
        <LikeC4ModelProvider likec4model={parsed.model}>
          <ReactLikeC4
            viewId={activeViewId}
            colorScheme={theme}
            background="transparent"
            controls
            showNavigationButtons
            enableElementDetails={!onComment}
            enableRelationshipDetails={!onComment}
            enableRelationshipBrowser={!onComment}
            enableDynamicViewWalkthrough
            onNavigateTo={showView}
            onNodeClick={
              onComment &&
              ((node) =>
                setSubject({
                  kind: 'element',
                  fqn: node.modelRef ?? node.deploymentRef ?? node.id,
                }))
            }
            onEdgeClick={
              onComment &&
              ((edge) =>
                setSubject({
                  kind: 'relationship',
                  source: edge.source,
                  target: edge.target,
                  label: edge.label,
                }))
            }
            onCanvasClick={onComment && (() => setSubject(null))}
            style={{ width: '100%', height: '100%' }}
          />
        </LikeC4ModelProvider>
        {onComment && subject && (
          <div className="absolute bottom-4 left-1/2 z-10 w-[min(560px,calc(100%-2rem))] -translate-x-1/2 rounded-md border border-github-border bg-github-bg-primary shadow-lg">
            <CommentForm
              key={JSON.stringify(subject)}
              title={`Comment on ${describeSubject(subject)}${
                subjectLine ? ` (line ${String(subjectLine)})` : ''
              }`}
              onSubmit={async (body) => {
                await onComment(
                  subjectLine ?? 1,
                  subjectLine ? body : `On \`${describeSubject(subject)}\`:\n\n${body}`,
                );
                setSubject(null);
              }}
              onCancel={() => setSubject(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
