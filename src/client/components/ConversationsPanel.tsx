import { MessagesSquare, X } from 'lucide-react';
import { useState, type MouseEvent as ReactMouseEvent } from 'react';

import type { CommentThread } from '../../types/diff';
import { threadLocation, threadTurn, type ThreadTurn } from '../utils/threadTurn';

interface ConversationsPanelProps {
  threads: CommentThread[];
  onSelect: (thread: CommentThread) => void;
  onClose: () => void;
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
export function ConversationsPanel({ threads, onSelect, onClose }: ConversationsPanelProps) {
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
