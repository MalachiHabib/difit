import { ChevronDown, ChevronRight, Maximize2, Shapes, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { DiffFile, ReviewWidget } from '../../types/diff';

import { getWidgetComponent } from './registry';

export const REVIEW_OVERVIEW_ID = 'review-overview';

type ReviewOverviewProps = {
  widgets: ReviewWidget[];
  files: DiffFile[];
  onOpenFile: (path: string) => void;
};

const widgetLabel = (widget: ReviewWidget, index: number) => widget.title ?? `Diagram ${index + 1}`;

/** Shows the review's widgets as a card above the changed files, one tab per widget. */
export function ReviewOverview({ widgets, files, onOpenFile }: ReviewOverviewProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selected, setSelected] = useState(0);
  const activeIndex = Math.min(selected, widgets.length - 1);
  const active = widgets[activeIndex];
  const Chevron = isOpen ? ChevronDown : ChevronRight;

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isFullscreen]);

  if (!active) return null;

  const openFile = (path: string) => {
    setIsFullscreen(false);
    onOpenFile(path);
  };

  const tabs = <WidgetTabs widgets={widgets} activeIndex={activeIndex} onSelect={setSelected} />;

  return (
    <section
      id={REVIEW_OVERVIEW_ID}
      aria-label="Review overview"
      className="mb-6 bg-github-bg-primary border-b border-github-border"
    >
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-github-border bg-github-bg-secondary px-5 py-3">
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          aria-expanded={isOpen}
          title={isOpen ? 'Collapse overview' : 'Expand overview'}
          className="flex items-center gap-2 text-sm font-semibold text-github-text-primary"
        >
          <Chevron size={16} className="text-github-text-muted" />
          <Shapes size={16} className="text-github-accent" />
          Overview
        </button>
        {tabs}
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            setIsFullscreen(true);
          }}
          title="Open fullscreen"
          aria-label="Open diagram fullscreen"
          className="ml-auto rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
        >
          <Maximize2 size={16} />
        </button>
      </header>

      {isOpen && <WidgetBody widget={active} files={files} onOpenFile={openFile} />}

      {isFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={widgetLabel(active, activeIndex)}
          className="fixed inset-0 z-50 flex bg-black/60 p-6"
          onClick={() => setIsFullscreen(false)}
        >
          <div
            className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-github-border bg-github-bg-primary"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex flex-wrap items-center gap-3 border-b border-github-border bg-github-bg-secondary px-5 py-3">
              <span className="flex items-center gap-2 text-sm font-semibold text-github-text-primary">
                <Shapes size={16} className="text-github-accent" />
                Overview
              </span>
              {tabs}
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                title="Close (Esc)"
                aria-label="Close fullscreen"
                className="ml-auto rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
              >
                <X size={16} />
              </button>
            </header>
            <div className="min-h-0 flex-1">
              <WidgetBody widget={active} files={files} onOpenFile={openFile} fullscreen />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function WidgetTabs({
  widgets,
  activeIndex,
  onSelect,
}: {
  widgets: ReviewWidget[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  if (widgets.length === 1 && widgets[0]) {
    return <span className="text-sm text-github-text-secondary">{widgetLabel(widgets[0], 0)}</span>;
  }

  return (
    <div role="tablist" aria-label="Diagrams" className="flex flex-wrap items-center gap-1">
      {widgets.map((widget, index) => (
        <button
          key={index}
          type="button"
          role="tab"
          aria-selected={index === activeIndex}
          onClick={() => onSelect(index)}
          className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
            index === activeIndex
              ? 'bg-github-bg-tertiary text-github-text-primary'
              : 'text-github-text-secondary hover:text-github-text-primary'
          }`}
        >
          {widgetLabel(widget, index)}
        </button>
      ))}
    </div>
  );
}

function WidgetBody({
  widget,
  files,
  onOpenFile,
  fullscreen,
}: {
  widget: ReviewWidget;
  files: DiffFile[];
  onOpenFile: (path: string) => void;
  fullscreen?: boolean;
}) {
  const Widget = getWidgetComponent(widget.type);

  if (!Widget) {
    return (
      <div className="space-y-2 p-4">
        <div className="text-sm text-github-danger">Unknown widget type "{widget.type}".</div>
        <pre className="whitespace-pre-wrap border border-github-border bg-github-bg-secondary p-3 text-sm font-mono text-github-text-primary">
          {widget.source}
        </pre>
      </div>
    );
  }

  return (
    <Widget source={widget.source} files={files} onOpenFile={onOpenFile} fullscreen={fullscreen} />
  );
}
