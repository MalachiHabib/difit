import type { CommentThread } from '../types';
import { Code, Workflow } from 'lucide-react';
import { Fragment, useRef, useState } from 'react';

import type { DiffFile, DiffSide, LineNumber, ReviewWidget } from '../../types/diff';
import { CommentButton } from '../components/comments/CommentButton';
import { CommentForm } from '../components/comments/CommentForm';
import { CommentThreadCard } from '../components/comments/CommentThreadCard';
import type { AppearanceSettings } from '../utils/appearanceSettings';

import { getWidgetComponent } from './registry';
import { SaveImageButton } from './SaveImageButton';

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
  onUpdateMessage: (threadId: string, messageId: string, newBody: string) => Promise<void>;
};

type ReviewOverviewProps = {
  widgets: ReviewWidget[];
  files: DiffFile[];
  onOpenFile: (path: string) => void;
  comments?: WidgetComments;
};

type WidgetView = 'diagram' | 'source';

const widgetLabel = (widget: ReviewWidget, index: number) => widget.title ?? `Diagram ${index + 1}`;

/** Shows the review's widgets as a page of their own, one tab per widget. */
export function ReviewOverview({ widgets, files, onOpenFile, comments }: ReviewOverviewProps) {
  const [selected, setSelected] = useState(0);
  const [view, setView] = useState<WidgetView>('diagram');
  const bodyRef = useRef<HTMLDivElement>(null);
  const activeIndex = Math.min(selected, widgets.length - 1);
  const active = widgets[activeIndex];

  if (!active) return null;

  const activeThreads = (active.file && comments?.threadsByFile.get(active.file.path)) || [];
  // An unknown widget type already shows its source, so it has nothing to switch to or save.
  const isKnown = getWidgetComponent(active.type) !== undefined;

  return (
    <section
      id="review-overview"
      aria-label="Review overview"
      className="flex h-full flex-col bg-github-bg-primary"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-github-border bg-github-bg-secondary px-5 py-2">
        <WidgetTabs widgets={widgets} activeIndex={activeIndex} onSelect={setSelected} />
        <div className="ml-auto flex items-center gap-2">
          {isKnown && (
            <ViewToggle view={view} onChange={setView} sourceComments={activeThreads.length} />
          )}
          {isKnown && view === 'diagram' && (
            <SaveImageButton target={bodyRef} fileName={widgetLabel(active, activeIndex)} />
          )}
        </div>
      </header>
      <div ref={bodyRef} className="min-h-0 flex-1 overflow-auto">
        {view === 'source' ? (
          <WidgetSource
            source={active.file?.content ?? active.source}
            filePath={active.file?.path}
            threads={activeThreads}
            comments={comments}
          />
        ) : (
          <WidgetBody widget={active} files={files} onOpenFile={onOpenFile} comments={comments} />
        )}
      </div>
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
}: {
  source: string;
  filePath?: string;
  threads: CommentThread[];
  comments?: WidgetComments;
}) {
  const [commentingLine, setCommentingLine] = useState<number | null>(null);
  const lines = source.replace(/\n$/, '').split('\n');
  const canComment = filePath !== undefined && comments !== undefined;

  return (
    <div
      aria-label="Diagram source"
      className="h-full overflow-auto py-3 font-mono text-xs leading-5 text-github-text-primary"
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
  comments,
}: {
  widget: ReviewWidget;
  files: DiffFile[];
  onOpenFile: (path: string) => void;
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
      syntaxTheme={comments?.syntaxTheme}
      onComment={
        comments && filePath
          ? (line, body) => comments.onAddComment(filePath, line, body, undefined, 'new')
          : undefined
      }
    />
  );
}
