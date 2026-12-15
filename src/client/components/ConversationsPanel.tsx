import { Check, ChevronDown, ChevronRight, Circle, SendHorizontal } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';

import type { CommentCategory, CommentThread } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import {
  chosenOption,
  firstLine,
  isAck,
  isAnswerPending,
  summaryOf,
  optionAnswer,
  parseOptions,
  threadState,
  type ThreadState,
} from '../../utils/threadState';
import { useCommentStyle } from '../contexts/CommentStyleContext';
import { threadLocation, threadTurn, type ThreadTurn } from '../utils/threadTurn';
import type { WidgetComments } from '../widgets/ReviewOverview';

import { CommentBodyRenderer } from './CommentBodyRenderer';
import { answerThread, OptionButtons, pickOption } from './CommentThreadCard';
import { CATEGORY_LABELS, CATEGORY_STYLES, ThreadLabels } from './ThreadLabels';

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

interface ThreadFilter {
  category?: CommentCategory;
  tag?: string;
}

const CATEGORY_ORDER: CommentCategory[] = ['problem', 'good', 'general'];

/** Whether a thread has the chosen category and tag. If none is chosen, returns true. */
function matchesFilter(thread: CommentThread, filter: ThreadFilter): boolean {
  return (
    (!filter.category || thread.category === filter.category) &&
    (!filter.tag || (thread.tags ?? []).includes(filter.tag))
  );
}

/**
 * Lists every comment thread beside the diff, split into threads waiting on the user and threads
 * waiting on the agent, so a long back-and-forth review stays easy to follow.
 */
export function ConversationsPanel({
  isOpen,
  agentWorking = false,
  agentListening = false,
  onSendToAgent,
  threads,
  onSelect,
  comments,
}: ConversationsPanelProps) {
  const style = useCommentStyle();
  const [width, setWidth] = useState(storedWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [tab, setTab] = useState<'comments' | 'chat'>('comments');
  const [filter, setFilter] = useState<ThreadFilter>({});
  const shown = threads.filter((thread) => matchesFilter(thread, filter));
  const generalThreads = shown.filter((thread) => thread.file === GENERAL_THREAD_PATH);
  const nonGeneral = shown.filter((thread) => thread.file !== GENERAL_THREAD_PATH);
  const newThreads = nonGeneral.filter((thread) => thread.isNew);
  const olderThreads = nonGeneral.filter((thread) => !thread.isNew);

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
            label="Comments"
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
        {tab === 'comments' && (
          <>
            {style === 'classic' && (
              <FilterBar threads={threads} filter={filter} onChange={setFilter} />
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {style === 'inbox' && <InboxGroups threads={nonGeneral} onSelect={onSelect} />}
              {style === 'decisions' && (
                <DecisionGroups threads={nonGeneral} onSelect={onSelect} comments={comments} />
              )}
              {style === 'classic' && newThreads.length > 0 && (
                <section aria-label="New since your last send">
                  <h3 className="sticky top-0 flex items-center gap-2 border-b border-github-border bg-github-bg-secondary px-4 py-2 text-xs font-semibold uppercase tracking-wide text-github-text-secondary">
                    <span aria-hidden className="h-2 w-2 rounded-full bg-github-accent" />
                    New since your last send
                    <span className="font-normal">{newThreads.length}</span>
                  </h3>
                  {newThreads.map((thread) => (
                    <ConversationRow key={thread.id} thread={thread} onSelect={onSelect} />
                  ))}
                </section>
              )}
              {style === 'classic' &&
                GROUPS.map(({ turn, label, empty }) => {
                  const group = olderThreads.filter((thread) => threadTurn(thread) === turn);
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
          </>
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

/**
 * Shows a chip for each category and tag the threads carry, with a count, to narrow the list to one
 * category and one tag. If no thread has a category or tag, shows nothing.
 */
function FilterBar({
  threads,
  filter,
  onChange,
}: {
  threads: CommentThread[];
  filter: ThreadFilter;
  onChange: (filter: ThreadFilter) => void;
}) {
  const categories = CATEGORY_ORDER.map((category) => ({
    category,
    count: threads.filter((thread) => thread.category === category).length,
  })).filter(({ count }) => count > 0);
  const tags = [...new Set(threads.flatMap((thread) => thread.tags ?? []))].sort().map((tag) => ({
    tag,
    count: threads.filter((thread) => thread.tags?.includes(tag)).length,
  }));

  if (categories.length === 0 && tags.length === 0) return null;

  const chip = 'inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium';
  const off = 'border border-github-border text-github-text-secondary hover:bg-github-bg-tertiary';

  return (
    <div
      role="group"
      aria-label="Filter conversations"
      className="flex flex-wrap gap-1.5 border-b border-github-border px-4 py-2"
    >
      {categories.map(({ category, count }) => {
        const pressed = filter.category === category;
        return (
          <button
            key={category}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange({ ...filter, category: pressed ? undefined : category })}
            className={`${chip} ${pressed ? CATEGORY_STYLES[category] : off}`}
          >
            {CATEGORY_LABELS[category]}
            <span className="font-normal opacity-75">{count}</span>
          </button>
        );
      })}
      {tags.map(({ tag, count }) => {
        const pressed = filter.tag === tag;
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange({ ...filter, tag: pressed ? undefined : tag })}
            className={`${chip} ${pressed ? 'bg-github-text-primary text-github-bg-primary' : off}`}
          >
            {tag}
            <span className="font-normal opacity-75">{count}</span>
          </button>
        );
      })}
    </div>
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
  const lastIsMine = messages.at(-1)?.author?.trim() === 'User';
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
          const mine = message.author?.trim() === 'User';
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
                className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${
                  mine
                    ? 'rounded-tr-sm bg-github-accent text-white'
                    : 'rounded-tl-sm border border-github-border bg-github-bg-secondary text-github-text-primary'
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
            className="rounded-full bg-github-accent p-2 text-white hover:opacity-90 disabled:opacity-40"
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
  plain = false,
}: {
  thread: CommentThread;
  onSelect: (thread: CommentThread) => void;
  /** Leaves out the category and tag badges. */
  plain?: boolean;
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
      <div className="mt-1 flex min-w-0 items-center gap-2">
        {!plain && <ThreadLabels thread={thread} />}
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

const INBOX_GROUPS: { state: ThreadState; label: string; empty?: string; folded?: boolean }[] = [
  { state: 'needs-you', label: 'Needs you', empty: 'Nothing needs you.' },
  { state: 'with-agent', label: 'With agent' },
  { state: 'note', label: 'Notes' },
  { state: 'done', label: 'Done', folded: true },
];

const GROUP_HEADING =
  'sticky top-0 z-[1] flex w-full items-center gap-2 border-b border-github-border bg-github-bg-secondary px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-github-text-secondary';

/** Shows a group heading that folds its rows away when clicked. */
function FoldingGroup({
  label,
  count,
  folded = false,
  accent = false,
  children,
}: {
  label: string;
  count: number;
  folded?: boolean;
  accent?: boolean;
  children: ReactNode;
}) {
  const [isFolded, setIsFolded] = useState(folded);
  const Chevron = isFolded ? ChevronRight : ChevronDown;
  return (
    <section aria-label={label}>
      <button
        type="button"
        aria-expanded={!isFolded}
        onClick={() => setIsFolded((value) => !value)}
        className={GROUP_HEADING}
      >
        <Chevron size={12} />
        <span className={accent ? 'text-github-accent' : ''}>{label}</span>
        <span className="font-normal">{count}</span>
      </button>
      {!isFolded && children}
    </section>
  );
}

/** Lists threads in piles by where they stand: needs you, with the agent, notes and done. */
function InboxGroups({
  threads,
  onSelect,
}: {
  threads: CommentThread[];
  onSelect: (thread: CommentThread) => void;
}) {
  return (
    <>
      {INBOX_GROUPS.map(({ state, label, empty, folded }) => {
        const group = threads.filter((thread) => threadState(thread) === state);
        if (group.length === 0 && !empty) return null;
        return (
          <FoldingGroup
            key={state}
            label={label}
            count={group.length}
            folded={folded}
            accent={state === 'needs-you' && group.length > 0}
          >
            {group.length === 0 && (
              <p className="px-4 py-3 text-xs text-github-text-muted">{empty}</p>
            )}
            {group.map((thread) =>
              state === 'done' ? (
                <CompactRow
                  key={thread.id}
                  thread={thread}
                  icon={<Check size={12} className="text-green-600" />}
                  text={firstLine(
                    (
                      thread.messages.find((message) => message.author?.trim() === 'User') ??
                      thread.messages[0]
                    )?.body ?? '',
                  )}
                  detail={summaryOf(thread.messages.at(-1)?.body ?? '')}
                  onSelect={onSelect}
                />
              ) : (
                <ConversationRow key={thread.id} thread={thread} onSelect={onSelect} plain />
              ),
            )}
          </FoldingGroup>
        );
      })}
    </>
  );
}

/**
 * Lists the agent's open questions with their options as buttons, then every thread you spoke on
 * as a checklist, then the agent's notes.
 */
function DecisionGroups({
  threads,
  onSelect,
  comments,
}: {
  threads: CommentThread[];
  onSelect: (thread: CommentThread) => void;
  comments?: WidgetComments;
}) {
  const decide = threads.filter(
    (thread) => threadState(thread) === 'needs-you' || isAnswerPending(thread),
  );
  const checklist = threads.filter((thread) => {
    const state = threadState(thread);
    return (state === 'with-agent' || state === 'done') && !isAnswerPending(thread);
  });
  const notes = threads.filter((thread) => threadState(thread) === 'note');
  const doneCount = checklist.filter((thread) => threadState(thread) === 'done').length;

  return (
    <>
      <FoldingGroup label="Decide" count={decide.length} accent={decide.length > 0}>
        {decide.length === 0 && (
          <p className="px-4 py-3 text-xs text-github-text-muted">Nothing to decide.</p>
        )}
        {decide.map((thread) => (
          <DecisionRow key={thread.id} thread={thread} onSelect={onSelect} comments={comments} />
        ))}
      </FoldingGroup>
      {checklist.length > 0 && (
        <FoldingGroup
          label={`Checklist · ${doneCount} of ${checklist.length} done`}
          count={checklist.length}
        >
          {checklist.map((thread) => {
            const done = threadState(thread) === 'done';
            const chosen = chosenOption(thread);
            const mine = thread.messages.find((message) => message.author?.trim() === 'User');
            return (
              <CompactRow
                key={thread.id}
                thread={thread}
                icon={
                  done ? (
                    <Check size={12} className="text-green-600" />
                  ) : (
                    <Circle size={12} className="text-github-text-muted" />
                  )
                }
                text={
                  chosen ? `Chose (${chosen.letter}) ${chosen.label}` : firstLine(mine?.body ?? '')
                }
                detail={done ? summaryOf(thread.messages.at(-1)?.body ?? '') : 'With agent'}
                tone={done ? 'done' : 'plain'}
                onSelect={onSelect}
              />
            );
          })}
        </FoldingGroup>
      )}
      {notes.length > 0 && (
        <FoldingGroup label="Notes" count={notes.length}>
          {notes.map((thread) => (
            <ConversationRow key={thread.id} thread={thread} onSelect={onSelect} plain />
          ))}
        </FoldingGroup>
      )}
    </>
  );
}

/** Shows an open question with its options as buttons, so it can be answered from the panel. */
function DecisionRow({
  thread,
  onSelect,
  comments,
}: {
  thread: CommentThread;
  onSelect: (thread: CommentThread) => void;
  comments?: WidgetComments;
}) {
  const answer = optionAnswer(thread);
  const [isWritingOther, setIsWritingOther] = useState(false);
  const [draft, setDraft] = useState('');
  const ask = answer?.ask ?? thread.messages.at(-1)?.body ?? '';
  const sendOther = () => {
    const body = draft.trim();
    if (!body || !answer || !comments) return;
    void answerThread(thread, answer, body, comments.onReplyToThread, comments.onUpdateMessage);
    setDraft('');
    setIsWritingOther(false);
  };
  const question = ask
    .split('\n')
    .filter((line) => line.trim() && parseOptions(line).length === 0)
    .map((line) => line.replace(/[*`]/g, '').trim());

  return (
    <div className="border-b border-github-border px-4 py-3">
      <button type="button" onClick={() => onSelect(thread)} className="block w-full text-left">
        <span className="block truncate font-mono text-xs text-github-text-secondary">
          {threadLocation(thread)}
        </span>
        {question.map((line, index) => (
          <span
            key={index}
            className={`mt-1 block text-sm ${index === 0 ? 'text-github-text-primary' : 'text-xs text-github-text-secondary'}`}
          >
            {line}
          </span>
        ))}
      </button>
      {answer && comments && (
        <div className="mt-2">
          <OptionButtons
            stacked
            answer={answer}
            onPick={(letter) => {
              setIsWritingOther(false);
              pickOption(
                thread,
                answer,
                letter,
                comments.onReplyToThread,
                comments.onUpdateMessage,
              );
            }}
            onOther={() => setIsWritingOther((open) => !open)}
            isWritingOther={isWritingOther}
          />
          {isWritingOther && (
            <div className="mt-1.5 flex items-end gap-1.5">
              <textarea
                autoFocus
                rows={2}
                aria-label="Your own answer"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    sendOther();
                  }
                  if (event.key === 'Escape') setIsWritingOther(false);
                }}
                placeholder="Write your own answer..."
                className="min-w-0 flex-1 resize-none rounded-md border border-github-border bg-github-bg-primary px-2 py-1.5 text-xs text-github-text-primary focus:border-github-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={sendOther}
                disabled={!draft.trim()}
                aria-label="Answer"
                title="Answer"
                className="rounded-full bg-github-accent p-1.5 text-white hover:opacity-90 disabled:opacity-40"
              >
                <SendHorizontal size={12} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Shows a thread as one line with an icon, for threads that need nothing from you. */
const ROW_TONES = {
  plain: 'hover:bg-github-bg-tertiary',
  done: 'opacity-60 hover:bg-github-bg-tertiary hover:opacity-100',
} as const;

function CompactRow({
  thread,
  icon,
  text,
  detail,
  tone = 'plain',
  onSelect,
}: {
  thread: CommentThread;
  icon: ReactNode;
  text: string;
  detail?: string;
  /** Greys out a done row. */
  tone?: 'plain' | 'done';
  onSelect: (thread: CommentThread) => void;
}) {
  const muted = tone === 'done';
  return (
    <button
      type="button"
      onClick={() => onSelect(thread)}
      className={`flex w-full items-start gap-2 border-b border-github-border px-4 py-2 text-left ${ROW_TONES[tone]}`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-sm ${muted ? 'text-github-text-secondary' : 'text-github-text-primary'}`}
        >
          {text}
        </span>
        <span className="block truncate text-xs text-github-text-muted">
          {detail ?? threadLocation(thread)}
        </span>
      </span>
    </button>
  );
}
