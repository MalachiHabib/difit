import { Check, SendHorizontal } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';

import type { CommentThread } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { isReviewer } from '../../utils/reviewProtocol';
import { firstLine, isAck } from '../../utils/threadState';
import { threadLocation } from '../utils/threadTurn';
import type { WidgetComments } from '../widgets/ReviewOverview';

import { CommentBodyRenderer } from './CommentBodyRenderer';

interface ConversationsPanelProps {
  isOpen: boolean;
  /** Whether the agent is working on the last send. */
  agentWorking?: boolean;
  /** Whether an agent is waiting for the next send. */
  agentListening?: boolean;
  /** Sends everything waiting to the agent. */
  onSendToAgent?: () => void;
  threads: CommentThread[];
  onSelect: (thread: CommentThread) => void;
  /** Thread actions, so the General box can add, reply to and resolve comments on the review as a whole. */
  comments?: WidgetComments;
  /** Replaces the list of threads in the first tab. */
  commentsView?: ReactNode;
  /** Names the first tab. */
  commentsLabel?: string;
  /** Where a thread's lines went, when difit knows better than its line number: lines removed. */
  placeOf?: (thread: CommentThread) => string | undefined;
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

/**
 * Lists every comment thread beside the diff in file order, with a chat for the change as a whole.
 */
export function ConversationsPanel({
  isOpen,
  agentWorking = false,
  agentListening = false,
  onSendToAgent,
  threads,
  onSelect,
  comments,
  commentsView,
  commentsLabel = 'Comments',
  placeOf,
}: ConversationsPanelProps) {
  const [width, setWidth] = useState(storedWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [tab, setTab] = useState<'comments' | 'chat'>('comments');
  const generalThreads = threads.filter((thread) => thread.file === GENERAL_THREAD_PATH);
  const nonGeneral = threads.filter((thread) => thread.file !== GENERAL_THREAD_PATH);

  // Dragging the left edge widens the panel as the pointer moves left.
  const startResize = (event: ReactMouseEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    let latest = startWidth;
    setIsResizing(true);
    const onMove = (move: MouseEvent) => {
      latest = clampWidth(startWidth - (move.clientX - startX));
      setWidth(latest);
    };
    const onUp = () => {
      window.localStorage.setItem(WIDTH_STORAGE_KEY, String(latest));
      setIsResizing(false);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const chatUnread = generalThreads.reduce(
    (count, thread) => count + (thread.newMessageIds?.length ?? 0),
    0,
  );

  return (
    <div
      className={`relative shrink-0 overflow-hidden ${isResizing ? '' : 'transition-[width] duration-300 ease-in-out'}`}
      style={{ width: isOpen ? width + 4 : 0 }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize conversations"
        title="Drag to resize conversations"
        onMouseDown={startResize}
        className="absolute inset-y-0 left-0 w-1 cursor-col-resize bg-github-border hover:bg-github-text-muted"
      />
      <aside
        aria-label="Conversations"
        aria-hidden={!isOpen}
        inert={!isOpen}
        style={{ width }}
        className="absolute inset-y-0 right-0 flex flex-col bg-github-bg-secondary"
      >
        <header
          role="tablist"
          aria-label="Conversations"
          className="flex h-9 shrink-0 items-end gap-1 border-b border-github-border px-2"
        >
          <PanelTab
            label={commentsLabel}
            count={nonGeneral.length}
            selected={tab === 'comments'}
            onClick={() => setTab('comments')}
          />
          <PanelTab
            label="Chat"
            count={chatUnread}
            highlight={chatUnread > 0}
            selected={tab === 'chat'}
            onClick={() => setTab('chat')}
          />
        </header>
        {tab === 'chat' && comments && (
          <GeneralChat
            threads={generalThreads}
            comments={comments}
            agentWorking={agentWorking}
            agentListening={agentListening}
            onSendToAgent={onSendToAgent}
          />
        )}
        {tab === 'comments' && commentsView}
        {tab === 'comments' && !commentsView && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {nonGeneral.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-github-text-muted">
                No comments yet.
              </p>
            )}
            {nonGeneral.map((thread) => (
              <ConversationRow
                key={thread.id}
                thread={thread}
                onSelect={onSelect}
                place={placeOf?.(thread)}
              />
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

/** Shows a tab in the conversations panel header, with a count. */
function PanelTab({
  label,
  count,
  selected,
  highlight = false,
  onClick,
}: {
  label: string;
  count: number;
  selected: boolean;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`-mb-px flex items-center gap-1.5 border-b-2 px-2.5 pb-2 pt-2 text-sm ${
        selected
          ? 'border-github-accent font-semibold text-github-text-primary'
          : 'border-transparent text-github-text-secondary hover:text-github-text-primary'
      }`}
    >
      {label}
      {count > 0 && (
        <span
          className={`rounded-full px-1.5 text-[10px] font-semibold ${
            highlight
              ? 'bg-github-accent text-white'
              : 'bg-github-bg-tertiary text-github-text-secondary'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * Shows the comments on the review as a whole as a chat, oldest first, with a box that sends a
 * message straight to the agent.
 */
function GeneralChat({
  threads,
  comments,
  agentWorking,
  agentListening,
  onSendToAgent,
}: {
  threads: CommentThread[];
  comments: WidgetComments;
  agentWorking: boolean;
  agentListening: boolean;
  onSendToAgent?: () => void;
}) {
  const [body, setBody] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const messages = threads
    .flatMap((thread) => thread.messages)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const latest = [...threads].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).at(-1);
  const lastIsMine = isReviewer(messages.at(-1)?.author);
  const lastIsSent = lastIsMine && !latest?.isUnsent;

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages.length, agentWorking]);

  const send = async () => {
    const text = body.trim();
    if (!text) return;
    setBody('');
    if (latest) {
      await comments.onReplyToThread(latest.id, text);
    } else {
      await comments.onAddComment(GENERAL_THREAD_PATH, 1, text, undefined, 'new');
    }
    // Let the new message reach the comment state before the send reads it.
    window.setTimeout(() => onSendToAgent?.(), 50);
  };

  return (
    <section aria-label="Chat" className="flex min-h-0 flex-1 flex-col bg-github-bg-primary">
      <div ref={logRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {messages.length === 0 && (
          <p className="px-1 pt-6 text-center text-xs text-github-text-muted">
            Ask about the change as a whole.
          </p>
        )}
        {messages.map((message) => {
          const mine = isReviewer(message.author);
          if (!mine && isAck(message.body)) {
            return (
              <p
                key={message.id}
                className="-mt-2 pr-1 text-right text-[11px] text-github-text-muted"
              >
                <Check size={11} className="inline" /> Seen by {message.author || 'agent'}
              </p>
            );
          }
          return (
            <div key={message.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              <span className="mb-0.5 px-1 text-[10px] text-github-text-muted">
                {mine ? 'You' : message.author || 'Agent'} · {timeOf(message.createdAt)}
              </span>
              <div
                className={`text-sm leading-relaxed text-github-text-primary ${
                  mine ? 'max-w-[85%] rounded-lg bg-github-bg-tertiary px-3 py-2' : 'w-full px-1'
                }`}
              >
                {mine ? (
                  <span className="whitespace-pre-wrap break-words">{message.body}</span>
                ) : (
                  <CommentBodyRenderer body={message.body} syntaxTheme={comments.syntaxTheme} />
                )}
              </div>
            </div>
          );
        })}
        {!agentWorking && !agentListening && lastIsSent && (
          <p className="px-1 text-right text-[11px] text-github-text-muted">
            Sent. No agent is listening, so it will see this when it next checks.
          </p>
        )}
      </div>
      <div className="shrink-0 border-t border-github-border p-2">
        <div className="flex items-end gap-2">
          <textarea
            aria-label="Chat message"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="Ask about the whole change..."
            rows={2}
            className="max-h-40 min-h-[40px] flex-1 resize-y rounded-lg border border-github-border bg-github-bg-secondary px-3 py-2 text-sm text-github-text-primary focus:border-github-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void send()}
            disabled={!body.trim()}
            aria-label="Send message"
            title="Send to the agent"
            className="rounded-md p-2 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary disabled:opacity-40"
          >
            <SendHorizontal size={14} />
          </button>
        </div>
      </div>
    </section>
  );
}

function ConversationRow({
  thread,
  onSelect,
  place,
}: {
  thread: CommentThread;
  onSelect: (thread: CommentThread) => void;
  place?: string;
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
          {place ?? threadLocation(thread)}
        </span>
        {replies > 0 && (
          <span className="ml-auto shrink-0 text-github-text-muted">
            {replies} {replies === 1 ? 'reply' : 'replies'}
          </span>
        )}
      </div>
      <div className="mt-1 flex min-w-0 items-center gap-2">
        <span className="min-w-0 truncate text-sm text-github-text-primary">
          {firstLine(root.body)}
        </span>
      </div>
      {last !== root && (
        <div className="mt-1 line-clamp-2 text-xs text-github-text-secondary">
          <span className="font-medium text-github-text-primary">{last.author || 'Agent'}:</span>{' '}
          {firstLine(last.body)}
        </div>
      )}
    </button>
  );
}
