import { ChevronUp, GitCommitHorizontal, MessageSquare, ScanSearch, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { CommentThread } from '../../../types/diff';
import type { Look } from '../../../types/look';
import { isWaiting } from '../../../utils/looks';
import { GENERAL_THREAD_PATH } from '../../../utils/commentFormatting';
import { useCommit } from '../../hooks/useCommit';
import type { RoundThread } from '../../hooks/useRounds';
import { draftSummary } from '../../utils/askReview';

import { CommentForm } from '../comments/CommentForm';
import { commitHeading, CommitSteps } from './CommitSteps';

type Props = {
  /** What you wrote since the last send. */
  drafts: RoundThread[];
  onWholeComment: (body: string) => Promise<void>;
  /** Goes to where a comment is. */
  onJump: (thread: CommentThread) => void;
  /** Takes back a message that hasn't been sent. */
  onRemove: (threadId: string, messageId: string) => void;
  onSend: () => Promise<void>;
  /** Design conversations still open, and where to go back to one. */
  looks: Look[];
  onLook: (look: Look) => void;
  /**
   * Changes when the commit may have. Null once there are rounds: then the last one ends in the
   * commit.
   */
  commitVersion: string | null;
};

const placeOf = ({ thread }: RoundThread) => {
  if (thread.file === GENERAL_THREAD_PATH) return 'whole change';
  const line = Array.isArray(thread.line) ? thread.line[0] : thread.line;
  return `${thread.file.split('/').at(-1)}:${line}`;
};

/**
 * The one place feedback goes out from, on every screen: what waits for the next send, a comment
 * on the whole change, and Send. With nothing to say about a change, it's where you commit it.
 */
export function SendBar(props: Props) {
  const { drafts, onWholeComment, onJump, onRemove, onSend, looks, onLook } = props;
  const [panel, setPanel] = useState<'list' | 'whole' | 'commit' | null>(null);
  const [isSending, setIsSending] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const canSend = drafts.length > 0 && !isSending;
  const canCommit = props.commitVersion !== null && drafts.length === 0;
  const { state, isBusy, act } = useCommit(canCommit, props.commitVersion ?? '');
  const commit = state?.repo && (state.request || state.repo.isDirty) ? state : null;
  // The list has nothing to show once its last comment is gone, nor the commit once you write one.
  const isGone = (panel === 'list' && drafts.length === 0) || (panel === 'commit' && !commit);
  const open = isGone ? null : panel;

  const send = async () => {
    if (!canSend) return;
    setIsSending(true);
    setPanel(null);
    try {
      await onSend();
    } finally {
      setIsSending(false);
    }
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
      // In a comment box the same keys add the comment.
      if (event.target instanceof Element && event.target.closest('input, textarea')) return;
      event.preventDefault();
      void sendRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (open !== 'list') return;
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !bar.current?.contains(event.target)) setPanel(null);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div
      ref={bar}
      data-own-keys
      role="region"
      aria-label="Next round"
      className="relative z-30 shrink-0 border-t border-github-border bg-github-bg-secondary"
      onKeyDown={(event) => {
        if (event.key === 'Escape') setPanel(null);
      }}
    >
      {open === 'whole' && (
        <div className="absolute bottom-full right-4 mb-2 w-[min(560px,calc(100vw-2rem))] rounded-lg border border-github-border bg-github-bg-primary p-3 shadow-xl">
          <CommentForm
            embedded
            title="On the whole change"
            submitLabel="Add comment"
            placeholder="Anything that isn't about one line…"
            onSubmit={async (body) => {
              await onWholeComment(body);
              setPanel(null);
            }}
            onCancel={() => setPanel(null)}
          />
        </div>
      )}
      {open === 'commit' && commit && (
        <div className="absolute bottom-full right-4 mb-2 w-[min(560px,calc(100vw-2rem))] space-y-3 rounded-lg border border-github-border bg-github-bg-primary p-3 text-center shadow-xl">
          {commitHeading(commit) && (
            <p className="font-semibold text-github-text-primary">{commitHeading(commit)}</p>
          )}
          <CommitSteps state={commit} isBusy={isBusy} onAct={act} />
        </div>
      )}
      {open === 'list' && (
        <ul className="absolute bottom-full left-4 mb-2 max-h-[50vh] w-[min(560px,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-github-border bg-github-bg-primary p-1.5 shadow-xl">
          {drafts.flatMap((draft) =>
            draft.sent.map((message) => {
              const isNew = draft.thread.messages[0]?.id === message.id;
              const isWhole = draft.thread.file === GENERAL_THREAD_PATH;
              // A new comment on the whole change lives only here, so there's nowhere to go.
              const isHere = isWhole && isNew;
              const text = (
                <>
                  <span className="block font-mono text-[11px] text-github-text-muted">
                    {placeOf(draft)}
                    {!isNew && ' · follow-up'}
                  </span>
                  <span
                    className={`block text-sm text-github-text-primary ${isHere ? 'whitespace-pre-wrap' : 'truncate'}`}
                  >
                    {message.body}
                  </span>
                </>
              );
              return (
                <li
                  key={message.id}
                  className={`flex items-start rounded-md ${isHere ? '' : 'hover:bg-github-bg-tertiary'}`}
                >
                  {isHere ? (
                    <div className="min-w-0 flex-1 px-2.5 py-1.5">{text}</div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPanel(null);
                        onJump(draft.thread);
                      }}
                      className="min-w-0 flex-1 px-2.5 py-1.5 text-left"
                    >
                      {text}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Remove this comment"
                    title="Remove"
                    onClick={() => onRemove(draft.thread.id, message.id)}
                    className="m-1.5 rounded p-1 text-github-text-muted hover:text-github-danger"
                  >
                    <X size={13} />
                  </button>
                </li>
              );
            }),
          )}
        </ul>
      )}

      <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-1.5 text-sm">
        <div className="min-w-0 flex-1">
          {drafts.length > 0 ? (
            <button
              type="button"
              aria-expanded={open === 'list'}
              onClick={() => setPanel(open === 'list' ? null : 'list')}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-left hover:bg-github-bg-tertiary"
            >
              <span className="font-semibold text-github-text-primary">Next round</span>
              <span className="text-github-text-secondary">· {draftSummary(drafts)}</span>
              <ChevronUp
                size={14}
                className={`text-github-text-muted ${open === 'list' ? 'rotate-180' : ''}`}
              />
            </button>
          ) : (
            <p className="px-2 font-semibold text-github-text-primary">Next round</p>
          )}
        </div>
        {looks.map((look) => {
          const hasAnswer = !isWaiting(look);
          const place = look.name ?? `${look.file.split('/').at(-1)}:${look.start}`;
          return (
            <button
              key={look.id}
              type="button"
              onClick={() => onLook(look)}
              title={`${look.file}:${look.start}${hasAnswer ? ' · answered' : ' · waiting for an answer'}`}
              className={`flex min-w-0 max-w-[220px] items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs text-[#a371f7] hover:bg-[#a371f7]/15 ${
                hasAnswer ? 'border-[#a371f7]' : 'border-dashed border-[#a371f7]/50'
              }`}
            >
              <ScanSearch size={13} className="shrink-0" />
              <span className="truncate font-mono">{place}</span>
              {hasAnswer && <span className="shrink-0 font-semibold">answered</span>}
            </button>
          );
        })}
        <button
          type="button"
          aria-expanded={open === 'whole'}
          onClick={() => setPanel(open === 'whole' ? null : 'whole')}
          className="flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
        >
          <MessageSquare size={14} /> Comment on the whole change
        </button>
        {commit ? (
          <button
            type="button"
            aria-expanded={open === 'commit'}
            onClick={() => {
              setPanel(open === 'commit' ? null : 'commit');
              if (!commit.request) void act('request');
            }}
            className="flex shrink-0 items-center gap-2 rounded-md bg-github-accent px-3.5 py-1.5 text-sm font-semibold text-white hover:opacity-90"
          >
            <GitCommitHorizontal size={14} /> Commit
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void send()}
            disabled={!canSend}
            className="flex shrink-0 items-center gap-2 rounded-md bg-github-accent px-3.5 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:bg-github-bg-tertiary disabled:text-github-text-muted"
          >
            <Send size={14} /> Send
            <span className="font-mono text-xs font-normal opacity-80">⌘↵</span>
          </button>
        )}
      </div>
    </div>
  );
}
