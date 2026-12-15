import { ChevronDown, ChevronRight, Code, Maximize2, Shapes, Workflow, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type RefObject } from 'react';

import type { CommentThread, DiffFile, DiffSide, LineNumber, ReviewWidget } from '../../types/diff';
import { CommentButton } from '../components/CommentButton';
import { CommentForm } from '../components/CommentForm';
import { CommentThreadCard } from '../components/CommentThreadCard';
import type { AppearanceSettings } from '../components/SettingsModal';

import { getWidgetComponent } from './registry';
import { SaveImageButton } from './SaveImageButton';

const REVIEW_OVERVIEW_ID = 'review-overview';

/** Comment threads and actions, so a widget read from a file takes comments on its source lines. */
export type WidgetComments = {
  threadsByFile: Map<string, CommentThread[]>;
  showAuthorBadges?: boolean;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  onAddComment: (
    file: string,
    line: LineNumber,
    body: string,
    codeContent?: string,
    side?: DiffSide,
  ) => Promise<void>;
  onRemoveThread: (threadId: string) => void;
  onReplyToThread: (threadId: string, body: string) => Promise<void>;
  onRemoveMessage: (threadId: string, messageId: string) => void;
  onUpdateMessage: (threadId: string, messageId: string, newBody: string) => void;
};

type ReviewOverviewProps = {
  widgets: ReviewWidget[];
  files: DiffFile[];
  onOpenFile: (path: string) => void;
  comments?: WidgetComments;
  /** Fills its container as a page of its own, with no collapse or fullscreen. */
  page?: boolean;
};

type WidgetView = 'diagram' | 'source';

const widgetLabel = (widget: ReviewWidget, index: number) => widget.title ?? `Diagram ${index + 1}`;

/** Shows the review's widgets as a card above the changed files, one tab per widget. */
export function ReviewOverview({
  widgets,
  files,
  onOpenFile,
  comments,
  page = false,
}: ReviewOverviewProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selected, setSelected] = useState(0);
  const [view, setView] = useState<WidgetView>('diagram');
  const inlineBodyRef = useRef<HTMLDivElement>(null);
  const fullscreenBodyRef = useRef<HTMLDivElement>(null);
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
  // An unknown widget type already shows its source, so it has nothing to switch to.
  const activeThreads = (active.file && comments?.threadsByFile.get(active.file.path)) || [];
  const viewToggle = getWidgetComponent(active.type) && (
    <ViewToggle view={view} onChange={setView} sourceComments={activeThreads.length} />
  );
  const saveButton = (target: RefObject<HTMLDivElement | null>) =>
    view === 'diagram' &&
    getWidgetComponent(active.type) && (
      <SaveImageButton target={target} fileName={widgetLabel(active, activeIndex)} />
    );
  const body = (fullscreen?: boolean) =>
    view === 'source' ? (
      <WidgetSource
        source={active.file?.content ?? active.source}
        filePath={active.file?.path}
        threads={activeThreads}
        comments={comments}
        fullscreen={fullscreen}
      />
    ) : (
      <WidgetBody
        widget={active}
        files={files}
        onOpenFile={openFile}
        fullscreen={fullscreen}
        comments={comments}
      />
    );

  if (page) {
    return (
      <section
        id={REVIEW_OVERVIEW_ID}
        aria-label="Review overview"
        className="flex h-full flex-col bg-github-bg-primary"
      >
        <header className="flex flex-wrap items-center gap-3 border-b border-github-border bg-github-bg-secondary px-5 py-2">
          {tabs}
          <div className="ml-auto flex items-center gap-2">
            {viewToggle}
            {saveButton(inlineBodyRef)}
          </div>
        </header>
        <div ref={inlineBodyRef} className="min-h-0 flex-1 overflow-auto">
          {body(true)}
        </div>
      </section>
    );
  }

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
        <div className="ml-auto flex items-center gap-2">
          {viewToggle}
          {isOpen && saveButton(inlineBodyRef)}
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
              setIsFullscreen(true);
            }}
            title="Open fullscreen"
            aria-label="Open diagram fullscreen"
            className="rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
          >
            <Maximize2 size={16} />
          </button>
        </div>
      </header>

      {isOpen && <div ref={inlineBodyRef}>{body()}</div>}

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
              <div className="ml-auto flex items-center gap-2">
                {viewToggle}
                {saveButton(fullscreenBodyRef)}
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  title="Close (Esc)"
                  aria-label="Close fullscreen"
                  className="rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
                >
                  <X size={16} />
                </button>
              </div>
            </header>
            <div ref={fullscreenBodyRef} className="min-h-0 flex-1">
              {body(true)}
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

const VIEW_OPTIONS = [
  { value: 'diagram', label: 'Diagram', Icon: Workflow },
  { value: 'source', label: 'Source', Icon: Code },
] as const;

function ViewToggle({
  view,
  onChange,
  sourceComments,
}: {
  view: WidgetView;
  onChange: (view: WidgetView) => void;
  sourceComments: number;
}) {
  return (
    <div
      role="group"
      aria-label="Show as"
      className="flex items-center rounded-md border border-github-border bg-github-bg-primary p-0.5"
    >
      {VIEW_OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={`flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors ${
            view === value
              ? 'bg-github-bg-tertiary text-github-text-primary'
              : 'text-github-text-secondary hover:text-github-text-primary'
          }`}
        >
          <Icon size={12} />
          {label}
          {value === 'source' && sourceComments > 0 && (
            <span
              title={`${sourceComments} comment${sourceComments === 1 ? '' : 's'} on the source`}
              className="rounded-full bg-github-bg-tertiary px-1.5 text-[10px] text-github-text-secondary"
            >
              {sourceComments}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Shows a widget's source text with line numbers. If the widget was read from a file, each line
 * takes comments, stored against that file's path and line numbers.
 */
function WidgetSource({
  source,
  filePath,
  threads,
  comments,
  fullscreen,
}: {
  source: string;
  filePath?: string;
  threads: CommentThread[];
  comments?: WidgetComments;
  fullscreen?: boolean;
}) {
  const [commentingLine, setCommentingLine] = useState<number | null>(null);
  const lines = source.replace(/\n$/, '').split('\n');
  const canComment = filePath !== undefined && comments !== undefined;

  return (
    <div
      aria-label="Diagram source"
      className={`overflow-auto py-3 font-mono text-xs leading-5 text-github-text-primary ${
        fullscreen ? 'h-full' : 'max-h-[60vh]'
      }`}
    >
      {lines.map((line, index) => {
        const lineNumber = index + 1;
        const lineThreads = threads.filter((thread) => threadEndLine(thread) === lineNumber);
        return (
          <Fragment key={index}>
            <div className="group flex">
              <span className="w-12 shrink-0 select-none pr-4 text-right text-github-text-muted">
                {lineNumber}
              </span>
              {canComment && (
                <span className="relative w-6 shrink-0 select-none opacity-0 group-hover:opacity-100">
                  <CommentButton
                    title="Comment on this line"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      setCommentingLine(lineNumber);
                    }}
                  />
                </span>
              )}
              <code className="whitespace-pre pr-4">{line || ' '}</code>
            </div>
            {comments &&
              lineThreads.map((thread) => (
                <div key={thread.id} className="m-2 mx-4 font-sans">
                  <CommentThreadCard
                    thread={thread}
                    showAuthorBadges={comments.showAuthorBadges}
                    onRemoveThread={comments.onRemoveThread}
                    onReplyToThread={comments.onReplyToThread}
                    onRemoveMessage={comments.onRemoveMessage}
                    onUpdateMessage={comments.onUpdateMessage}
                    syntaxTheme={comments.syntaxTheme}
                  />
                </div>
              ))}
            {canComment && commentingLine === lineNumber && (
              <div className="font-sans">
                <CommentForm
                  onSubmit={async (body) => {
                    await comments.onAddComment(filePath, lineNumber, body, undefined, 'new');
                    setCommentingLine(null);
                  }}
                  onCancel={() => setCommentingLine(null)}
                  syntaxTheme={comments.syntaxTheme}
                  filename={filePath}
                />
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

/** The line a thread sits under: its only line, or the last line of its range. */
function threadEndLine(thread: CommentThread): number {
  return Array.isArray(thread.line) ? thread.line[1] : thread.line;
}

function WidgetBody({
  widget,
  files,
  onOpenFile,
  fullscreen,
  comments,
}: {
  widget: ReviewWidget;
  files: DiffFile[];
  onOpenFile: (path: string) => void;
  fullscreen?: boolean;
  comments?: WidgetComments;
}) {
  const Widget = getWidgetComponent(widget.type);
  const filePath = widget.file?.path;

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
    <Widget
      source={widget.source}
      files={files}
      onOpenFile={onOpenFile}
      fullscreen={fullscreen}
      syntaxTheme={comments?.syntaxTheme}
      onComment={
        comments && filePath
          ? (line, body) => comments.onAddComment(filePath, line, body, undefined, 'new')
          : undefined
      }
    />
  );
}
