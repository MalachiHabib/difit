import { Check, ChevronDown, ChevronRight, Edit2, MessageSquare, Trash2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { type CommentThread, type DiffCommentMessage } from '../../types/diff';
import { useCommentStyle } from '../contexts/CommentStyleContext';
import { useClickOutside } from '../hooks/useClickOutside';
import {
  chosenOption,
  firstLine,
  isAck,
  isAnswerPending,
  isSettled,
  summaryOf,
  optionAnswer,
  threadState,
  type OptionAnswer,
  type ThreadState,
} from '../../utils/threadState';
import { threadLocation, threadTurn } from '../utils/threadTurn';

import { CommentBodyRenderer } from './CommentBodyRenderer';
import { CommentForm } from './CommentForm';
import type { AppearanceSettings } from './SettingsModal';
import { ThreadLabels } from './ThreadLabels';
import { isReviewer } from '../../utils/reviewProtocol';

interface ThreadMessageItemProps {
  message: DiffCommentMessage;
  showAuthorBadge: boolean;
  isNew?: boolean;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  filename?: string;
  originalCode?: string;
  onUpdate: (newBody: string) => void;
  onDelete?: () => void;
  onClick?: (e: React.MouseEvent) => void;
}

function ThreadMessageItem({
  message,
  showAuthorBadge,
  isNew = false,
  syntaxTheme,
  filename,
  originalCode,
  onUpdate,
  onDelete,
  onClick,
}: ThreadMessageItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const confirmContainerRef = useRef<HTMLDivElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const showAuthorHeader = showAuthorBadge && Boolean(message.author);
  const isUserAuthoredMessage = isReviewer(message.author);

  useClickOutside(confirmContainerRef, () => setIsConfirming(false), isConfirming);

  useEffect(() => {
    if (!isConfirming) return;

    confirmButtonRef.current?.focus();

    // Capture phase so Escape only cancels the confirmation and never reaches
    // surrounding Escape handlers (e.g. the CommentsListModal close hotkey).
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setIsConfirming(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [isConfirming]);

  const handleStartEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
  };

  const handleSaveEdit = (nextBody: string) => {
    if (nextBody !== message.body) {
      onUpdate(nextBody);
    }
    setIsEditing(false);
    return Promise.resolve();
  };

  return (
    <div className={isEditing ? '' : 'flex min-w-0 items-start gap-3'} onClick={onClick}>
      {!isEditing ? (
        <>
          <div className="min-w-0 flex-1">
            {(showAuthorHeader || isNew) && (
              <div className="mb-2 flex min-w-0 items-center gap-2 pr-2 text-xs text-github-text-secondary">
                {showAuthorHeader && (
                  <span className="inline-flex items-center rounded-full border border-github-border bg-github-bg-primary px-2 py-0.5 text-[11px] font-medium text-github-text-primary">
                    {message.author}
                  </span>
                )}
                {isNew && (
                  <span
                    className="inline-flex items-center rounded-full bg-github-accent px-2 py-0.5 text-[11px] font-semibold text-white"
                    title="Added since you last sent comments"
                  >
                    New
                  </span>
                )}
              </div>
            )}

            <CommentBodyRenderer
              body={message.body}
              originalCode={originalCode}
              filename={filename}
              syntaxTheme={syntaxTheme}
            />
          </div>
          {isUserAuthoredMessage &&
            (isConfirming ? (
              <div
                ref={confirmContainerRef}
                className="flex shrink-0 items-center gap-1.5 pt-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="whitespace-nowrap text-xs text-github-text-secondary">
                  Delete?
                </span>
                <button
                  ref={confirmButtonRef}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsConfirming(false);
                    onDelete?.();
                  }}
                  className="whitespace-nowrap rounded border border-github-border bg-github-bg-tertiary px-2 py-1 text-xs font-medium text-github-danger transition-all hover:bg-github-bg-primary"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsConfirming(false);
                  }}
                  className="whitespace-nowrap rounded border border-github-border bg-github-bg-tertiary px-2 py-1 text-xs text-github-text-primary transition-all hover:bg-github-bg-primary"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex shrink-0 items-start gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleStartEdit}
                  className="rounded border border-github-border bg-github-bg-tertiary p-1.5 text-github-text-primary transition-all hover:bg-github-bg-primary"
                  title="Edit message"
                >
                  <Edit2 size={12} />
                </button>
                {onDelete && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsConfirming(true);
                    }}
                    className="rounded border border-github-border bg-github-bg-tertiary p-1.5 text-github-danger transition-all hover:bg-github-bg-primary"
                    title="Delete reply"
                    aria-label="Delete reply"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
        </>
      ) : (
        <CommentForm
          onSubmit={handleSaveEdit}
          onCancel={handleCancelEdit}
          selectedCode={originalCode}
          syntaxTheme={syntaxTheme}
          filename={filename}
          initialValue={message.body}
          embedded={true}
          title="Edit comment"
          submitLabel="Save"
          placeholder="Edit your message..."
        />
      )}
    </div>
  );
}

interface CommentThreadCardProps {
  thread: CommentThread;
  showAuthorBadges?: boolean;
  onRemoveThread: (threadId: string) => void;
  onReplyToThread: (threadId: string, body: string) => Promise<void>;
  onRemoveMessage: (threadId: string, messageId: string) => void;
  onUpdateMessage: (threadId: string, messageId: string, newBody: string) => void;
  onClick?: (e: React.MouseEvent) => void;
  /** Replaces the file and line shown in the header. */
  location?: string;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  /** Opens the thread even if it is done. */
  startOpen?: boolean;
}

export function CommentThreadCard({
  thread,
  showAuthorBadges = false,
  onRemoveThread,
  onReplyToThread,
  onRemoveMessage,
  onUpdateMessage,
  onClick,
  location,
  syntaxTheme,
  startOpen = false,
}: CommentThreadCardProps) {
  const style = useCommentStyle();
  const isClassic = style === 'classic';
  const state = threadState(thread);
  const [isReplying, setIsReplying] = useState(false);
  const [isWritingOther, setIsWritingOther] = useState(false);
  // A thread folds away once it needs nothing from the reviewer: the agent acted on it, or, in
  // Decisions, the reviewer picked an option.
  const settled = isSettled(thread, style);
  const [isCollapsed, setIsCollapsed] = useState(settled && !startOpen);
  const [showAllReplies, setShowAllReplies] = useState(false);
  const turn = threadTurn(thread);

  useEffect(() => {
    if (settled && !startOpen) setIsCollapsed(true);
  }, [settled, startOpen]);

  const toggleCollapsed = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsCollapsed((prev) => !prev);
  };

  const rootMessage = thread.messages[0];
  if (!rootMessage) return null;
  // A long thread shows its opening comment and latest two replies, so the current point stays in view.
  const replies = thread.messages.slice(1);
  const hiddenReplies = showAllReplies || replies.length <= 3 ? 0 : replies.length - 2;
  const lastMessage = thread.messages.at(-1) ?? rootMessage;
  // Options stay pickable while the agent waits on an answer, and while a picked one is unsent.
  const answer =
    style === 'decisions' && (state === 'needs-you' || isAnswerPending(thread))
      ? optionAnswer(thread)
      : undefined;
  const chosen = style === 'decisions' ? chosenOption(thread) : undefined;
  const collapsedSummary =
    chosen && state !== 'needs-you'
      ? `You chose (${chosen.letter}) ${chosen.label}`
      : state === 'done'
        ? summaryOf(lastMessage.body)
        : firstLine(rootMessage.body);

  return (
    <div
      id={`comment-thread-${thread.id}`}
      data-thread-state={isClassic ? undefined : state}
      className={`rounded-md border p-3 shadow-sm transition-all ${
        isClassic
          ? 'border-yellow-600/50 border-l-4 border-l-yellow-400 bg-github-bg-tertiary'
          : CARD_STYLES[state]
      } ${onClick ? 'cursor-pointer hover:shadow-md' : ''}`}
      onClick={onClick}
    >
      <div className={`flex items-center justify-between gap-3 ${isCollapsed ? '' : 'mb-3'}`}>
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-github-text-secondary">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? 'Expand thread' : 'Collapse thread'}
            title={isCollapsed ? 'Expand thread' : 'Collapse thread'}
            className="shrink-0 rounded p-0.5 text-github-text-secondary transition-colors hover:bg-github-bg-primary hover:text-github-text-primary"
          >
            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
          <span
            className="font-mono px-1 py-0.5 rounded overflow-hidden text-ellipsis whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-yellow-path-bg)',
              color: 'var(--color-yellow-path-text)',
            }}
          >
            {location ?? threadLocation(thread)}
          </span>
          {!isClassic && <StatePill state={state} />}
          {thread.isNew && (
            <span
              className="inline-flex h-5 shrink-0 items-center rounded-full bg-github-accent px-2 text-[10px] font-semibold text-white"
              title="Added since you last sent comments"
            >
              New
            </span>
          )}
          {isClassic && (
            <span
              className={`inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full px-2 text-[10px] font-medium ${
                turn === 'you'
                  ? 'bg-github-accent/15 text-github-accent'
                  : 'border border-github-border text-github-text-muted'
              }`}
            >
              <span
                aria-hidden
                className={`h-1.5 w-1.5 rounded-full ${turn === 'you' ? 'bg-github-accent' : 'bg-github-text-muted'}`}
              />
              {turn === 'you' ? 'Your turn' : 'Waiting on agent'}
            </span>
          )}
          {isClassic && <ThreadLabels thread={thread} />}
          {thread.isOutdated && (
            <span
              className="inline-flex h-5 shrink-0 items-center rounded-full border border-github-text-muted px-2 text-[10px] font-medium text-github-text-muted"
              title="Code has changed since this comment was made"
              aria-label="Outdated comment"
            >
              Outdated
            </span>
          )}
          {isCollapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
              title="Expand thread"
            >
              <span className="min-w-0 flex-1 truncate text-github-text-secondary">
                {isClassic ? rootMessage.body.split('\n')[0] : collapsedSummary}
              </span>
              <span
                className="inline-flex shrink-0 items-center gap-1 text-github-text-muted"
                aria-label={`${thread.messages.length} messages in thread`}
              >
                <MessageSquare size={12} />
                {thread.messages.length}
              </span>
            </button>
          )}
        </div>
        {!isCollapsed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemoveThread(thread.id);
            }}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-github-border bg-github-bg-primary px-2 py-1 text-xs font-medium text-github-accent transition-all hover:bg-github-bg-secondary"
            title="Resolve thread"
            aria-label="Resolve thread"
          >
            <Check size={12} />
            Resolve
          </button>
        )}
      </div>

      {!isCollapsed && (
        <div className="space-y-3">
          <ThreadMessageItem
            message={rootMessage}
            showAuthorBadge={showAuthorBadges}
            isNew={thread.newMessageIds?.includes(rootMessage.id)}
            syntaxTheme={syntaxTheme}
            filename={thread.file}
            originalCode={thread.codeContent}
            onUpdate={(newBody) => onUpdateMessage(thread.id, rootMessage.id, newBody)}
          />

          {hiddenReplies > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowAllReplies(true);
              }}
              className="ml-4 border-l border-dashed border-github-border pl-3 text-xs text-github-accent hover:underline"
            >
              Show {hiddenReplies} earlier {hiddenReplies === 1 ? 'reply' : 'replies'}
            </button>
          )}

          {replies.slice(hiddenReplies).map((message) =>
            !isReviewer(message.author) && isAck(message.body) ? (
              <p
                key={message.id}
                className="ml-4 flex items-center gap-1 border-l border-github-border pl-3 text-xs text-github-text-muted"
              >
                <Check size={12} /> Acknowledged by {message.author || 'agent'}
              </p>
            ) : (
              <div key={message.id} className="ml-4 border-l border-github-border pl-3">
                <ThreadMessageItem
                  message={message}
                  showAuthorBadge={showAuthorBadges}
                  isNew={thread.newMessageIds?.includes(message.id)}
                  syntaxTheme={syntaxTheme}
                  filename={thread.file}
                  originalCode={thread.codeContent}
                  onUpdate={(newBody) => onUpdateMessage(thread.id, message.id, newBody)}
                  onDelete={() => onRemoveMessage(thread.id, message.id)}
                />
              </div>
            ),
          )}

          {answer && (
            <div className="ml-4 border-l border-github-border pl-3">
              <OptionButtons
                answer={answer}
                onPick={(letter) => {
                  setIsWritingOther(false);
                  setIsReplying(false);
                  pickOption(thread, answer, letter, onReplyToThread, onUpdateMessage);
                }}
                onOther={() => {
                  setIsWritingOther(true);
                  setIsReplying(true);
                }}
                isWritingOther={isWritingOther}
              />
            </div>
          )}

          <div
            className="ml-4 border-l border-github-border pl-3"
            onClick={(e) => e.stopPropagation()}
          >
            {isReplying ? (
              <CommentForm
                onSubmit={async (body) => {
                  if (isWritingOther && answer) {
                    await answerThread(thread, answer, body, onReplyToThread, onUpdateMessage);
                  } else {
                    await onReplyToThread(thread.id, body);
                  }
                  setIsReplying(false);
                  setIsWritingOther(false);
                }}
                onCancel={() => {
                  setIsReplying(false);
                  setIsWritingOther(false);
                }}
                selectedCode={thread.codeContent}
                syntaxTheme={syntaxTheme}
                filename={thread.file}
                embedded={true}
                title="Reply to thread"
                submitLabel="Reply"
                placeholder={isWritingOther ? 'Write your own answer...' : 'Write a reply...'}
              />
            ) : (
              <button
                type="button"
                data-reply-trigger="true"
                onFocus={() => setIsReplying(true)}
                onClick={() => setIsReplying(true)}
                className="w-full cursor-text rounded border border-github-border bg-github-bg-secondary px-3 py-1.5 text-left text-sm text-github-text-muted transition-colors hover:border-github-text-secondary"
              >
                Write a reply...
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const CARD_STYLES: Record<ThreadState, string> = {
  'needs-you': 'border-github-accent/60 border-l-4 border-l-github-accent bg-github-bg-tertiary',
  'with-agent': 'border-github-border border-l-4 border-l-github-text-muted bg-github-bg-secondary',
  note: 'border-github-border border-l-4 border-l-github-border bg-github-bg-secondary',
  done: 'border-github-border border-l-4 border-l-green-600/60 bg-github-bg-secondary opacity-80',
};

const STATE_PILLS: Record<ThreadState, { label: string; className: string }> = {
  'needs-you': { label: 'Needs you', className: 'bg-github-accent text-white' },
  'with-agent': {
    label: 'With agent',
    className: 'border border-github-border text-github-text-muted',
  },
  note: { label: 'Note', className: 'border border-github-border text-github-text-secondary' },
  done: { label: 'Done', className: 'bg-green-600/15 text-green-600' },
};

/** Shows where a thread stands as a small pill. */
function StatePill({ state }: { state: ThreadState }) {
  const pill = STATE_PILLS[state];
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[10px] font-semibold ${pill.className}`}
    >
      {state === 'done' && <Check size={10} />}
      {pill.label}
    </span>
  );
}

/** Answers a thread's options with a letter. If the reviewer already picked one, changes that answer. */
export function pickOption(
  thread: CommentThread,
  answer: OptionAnswer,
  letter: string,
  onReplyToThread: (threadId: string, body: string) => Promise<void>,
  onUpdateMessage: (threadId: string, messageId: string, newBody: string) => void,
) {
  if (answer.chosen?.letter === letter && answer.isPending) return;
  void answerThread(thread, answer, letter, onReplyToThread, onUpdateMessage);
}

/** Answers a thread's options, changing the unsent answer if there is one. */
export function answerThread(
  thread: CommentThread,
  answer: OptionAnswer,
  body: string,
  onReplyToThread: (threadId: string, body: string) => Promise<void>,
  onUpdateMessage: (threadId: string, messageId: string, newBody: string) => void,
): Promise<void> {
  if (answer.answerId && answer.isPending) {
    onUpdateMessage(thread.id, answer.answerId, body);
    return Promise.resolve();
  }
  return onReplyToThread(thread.id, body);
}

/** Shows a thread's options as buttons, with the picked one filled in, and a button to write your own. */
export function OptionButtons({
  answer,
  onPick,
  onOther,
  isWritingOther = false,
  stacked = false,
}: {
  answer: OptionAnswer;
  onPick: (letter: string) => void;
  onOther: () => void;
  isWritingOther?: boolean;
  stacked?: boolean;
}) {
  const isOther = isWritingOther || (answer.answerId !== undefined && !answer.chosen);
  return (
    <div
      role="group"
      aria-label="Answer"
      className={`flex gap-1.5 ${stacked ? 'flex-col' : 'flex-wrap'}`}
      onClick={(e) => e.stopPropagation()}
    >
      {answer.options.map((option, index) => {
        const picked = !isOther && answer.chosen?.letter === option.letter;
        const recommended = !isOther && !answer.chosen && index === 0;
        return (
          <button
            key={option.letter}
            type="button"
            aria-pressed={picked}
            onClick={() => onPick(option.letter)}
            title={option.label}
            className={`flex max-w-full items-center gap-1.5 truncate rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
              picked
                ? 'border-github-accent bg-github-accent text-white'
                : recommended
                  ? 'border-github-accent bg-github-bg-primary text-github-text-primary hover:bg-github-bg-secondary'
                  : 'border-github-border bg-github-bg-primary text-github-text-primary hover:bg-github-bg-secondary'
            } ${isOther ? 'opacity-50 hover:opacity-100' : ''}`}
          >
            {picked && <Check size={12} className="shrink-0" />}
            <span className="truncate">
              ({option.letter}) {option.label}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        aria-pressed={isOther}
        onClick={onOther}
        className={`rounded-md border border-dashed px-2.5 py-1.5 text-left text-xs hover:bg-github-bg-secondary hover:text-github-text-primary ${
          isOther
            ? 'border-github-accent text-github-text-primary'
            : 'border-github-border text-github-text-secondary'
        }`}
      >
        Something else...
      </button>
      {answer.isPending && (
        <span className="self-center text-[11px] text-github-text-muted">
          Sends with your next send
        </span>
      )}
    </div>
  );
}
