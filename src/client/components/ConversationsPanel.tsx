import { MessagesSquare, X } from 'lucide-react';
import { useState, type MouseEvent as ReactMouseEvent } from 'react';

import type { CommentThread } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { threadLocation, threadTurn, type ThreadTurn } from '../utils/threadTurn';
import type { WidgetComments } from '../widgets/ReviewOverview';

import { CommentThreadCard } from './CommentThreadCard';

interface ConversationsPanelProps {
  threads: CommentThread[];
  onSelect: (thread: CommentThread) => void;
  onClose: () => void;
  /** Thread actions, so the General box can add, reply to and resolve comments on the review as a whole. */
  comments?: WidgetComments;
}

const WIDTH_STORAGE_KEY = 'difit.conversationsWidth';
const MIN_WIDTH = 240;
const MAX_WIDTH = 640;
const DEFAULT_WIDTH = 320;

const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width));

/** Reads the panel width the user last dragged to. If none is stored, returns the default width. */
function storedWidth(): number {
  const stored = Number(window.localStorage.getItem(WIDTH_STORAGE_KEY));
  return stored > 0 ? clampWidth(stored) : DEFAULT_WIDTH;
}

const GROUPS: { turn: ThreadTurn; label: string; empty: string }[] = [
  { turn: 'you', label: 'Your turn', empty: 'Nothing waiting on you.' },
  { turn: 'agent', label: 'Waiting on agent', empty: 'Nothing waiting on the agent.' },
];

/** The first line of a message, without markdown emphasis, for a one-line preview. */
function firstLine(body: string): string {
  return (body.split('\n').find((line) => line.trim()) ?? '').replace(/[*_`]/g, '').trim();
}

/**
 * Lists every comment thread beside the diff, split into threads waiting on the user and threads
 * waiting on the agent, so a long back-and-forth review stays easy to follow.
 */
export function ConversationsPanel({
  threads,
  onSelect,
  onClose,
  comments,
}: ConversationsPanelProps) {
  const [width, setWidth] = useState(storedWidth);

  // Dragging the left edge widens the panel as the pointer moves left.
  const startResize = (event: ReactMouseEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    let latest = startWidth;
    const onMove = (move: MouseEvent) => {
      latest = clampWidth(startWidth - (move.clientX - startX));
      setWidth(latest);
    };
    const onUp = () => {
      window.localStorage.setItem(WIDTH_STORAGE_KEY, String(latest));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize conversations"
        title="Drag to resize conversations"
        onMouseDown={startResize}
        className="w-1 shrink-0 cursor-col-resize bg-github-border hover:bg-github-text-muted"
      />
      <aside
        aria-label="Conversations"
        style={{ width }}
        className="flex shrink-0 flex-col bg-github-bg-secondary"
      >
        <header className="flex h-9 items-center gap-2 border-b border-github-border px-4 text-sm font-semibold text-github-text-primary">
          <MessagesSquare size={16} className="text-github-accent" />
          Conversations
          <span className="font-normal text-github-text-muted">({threads.length})</span>
          <button
            type="button"
            onClick={onClose}
            title="Hide conversations"
            aria-label="Hide conversations"
            className="ml-auto rounded p-1 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
          >
            <X size={14} />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto">
          {comments && (
            <GeneralComments
              threads={threads.filter((thread) => thread.file === GENERAL_THREAD_PATH)}
              comments={comments}
            />
          )}
          {GROUPS.map(({ turn, label, empty }) => {
            const group = threads.filter((thread) => threadTurn(thread) === turn);
            return (
              <section key={turn} aria-label={label}>
                <h3 className="sticky top-0 flex items-center gap-2 border-b border-github-border bg-github-bg-secondary px-4 py-2 text-xs font-semibold uppercase tracking-wide text-github-text-secondary">
                  <span
                    aria-hidden
                    className={`h-2 w-2 rounded-full ${turn === 'you' ? 'bg-github-accent' : 'bg-github-text-muted'}`}
                  />
                  {label}
                  <span className="font-normal">{group.length}</span>
                </h3>
                {group.length === 0 && (
                  <p className="px-4 py-3 text-xs text-github-text-muted">{empty}</p>
                )}
                {group.map((thread) => (
                  <ConversationRow key={thread.id} thread={thread} onSelect={onSelect} />
                ))}
              </section>
            );
          })}
        </div>
      </aside>
    </>
  );
}

/** Lists the comments on the review as a whole, with a box to add one. */
function GeneralComments({
  threads,
  comments,
}: {
  threads: CommentThread[];
  comments: WidgetComments;
}) {
  const [body, setBody] = useState('');

  const add = async () => {
    await comments.onAddComment(GENERAL_THREAD_PATH, 1, body.trim(), undefined, 'new');
    setBody('');
  };

  return (
    <section aria-label="General" className="space-y-2 border-b border-github-border p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-github-text-secondary">
        General
      </h3>
      {threads.map((thread) => (
        <CommentThreadCard
          key={thread.id}
          thread={thread}
          showAuthorBadges={comments.showAuthorBadges}
          onRemoveThread={comments.onRemoveThread}
          onReplyToThread={comments.onReplyToThread}
          onRemoveMessage={comments.onRemoveMessage}
          onUpdateMessage={comments.onUpdateMessage}
          syntaxTheme={comments.syntaxTheme}
        />
      ))}
      <textarea
        aria-label="General comment"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Comment on the review as a whole..."
        rows={2}
        className="w-full resize-y rounded border border-github-border bg-github-bg-primary px-2 py-1.5 text-sm text-github-text-primary focus:border-blue-600 focus:outline-none"
      />
      <button
        type="button"
        onClick={() => void add()}
        disabled={!body.trim()}
        className="rounded border border-github-border bg-github-bg-tertiary px-3 py-1 text-xs font-medium text-github-text-primary hover:bg-github-bg-primary disabled:opacity-50"
      >
        Add
      </button>
    </section>
  );
}

function ConversationRow({
  thread,
  onSelect,
}: {
  thread: CommentThread;
  onSelect: (thread: CommentThread) => void;
}) {
  const root = thread.messages[0];
  const last = thread.messages.at(-1);
  if (!root || !last) return null;
  const replies = thread.messages.length - 1;

  return (
    <button
      type="button"
      onClick={() => onSelect(thread)}
      className="block w-full border-b border-github-border px-4 py-2.5 text-left hover:bg-github-bg-tertiary"
    >
      <div className="flex items-center gap-2 text-xs">
        <span className="min-w-0 truncate font-mono text-github-text-secondary">
          {threadLocation(thread)}
        </span>
        {replies > 0 && (
          <span className="ml-auto shrink-0 text-github-text-muted">
            {replies} {replies === 1 ? 'reply' : 'replies'}
          </span>
        )}
      </div>
      <div className="mt-1 truncate text-sm text-github-text-primary">{firstLine(root.body)}</div>
      {last !== root && (
        <div className="mt-1 line-clamp-2 text-xs text-github-text-secondary">
          <span className="font-medium text-github-text-primary">{last.author || 'Agent'}:</span>{' '}
          {firstLine(last.body)}
        </div>
      )}
    </button>
  );
}
