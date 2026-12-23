import { Check, Maximize2, Reply, ScanSearch, Undo2 } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';

import type { DiffCommentMessage } from '../../../types/diff';
import { useAskChunks } from '../../hooks/useAskChunks';
import type { RoundContent, ThreadHistory } from '../../hooks/useRounds';
import { lensViewsFor, viewsNamed, type Ask, type FollowUp } from '../../utils/askReview';
import { isAgentStarted } from '../../utils/threadTurn';

import { AskCode } from './AskCode';
import { CommentBodyRenderer } from '../comments/CommentBodyRenderer';
import { CommentForm } from '../comments/CommentForm';
import { DeleteButton } from '../DeleteButton';
import { Kbd, PURPLE, viewIdsOf } from './RoundParts';
import type { AppearanceSettings } from '../../utils/appearanceSettings';

const InlineDiagram = lazy(() => import('../../widgets/InlineDiagram'));

/** One ask in full: what was said, the code it's about and your verdict on it. */
export function AskPane({
  ask,
  onPeek,
  onLook,
  content,
  history,
  diagramSource,
  isCurrentSource,
  syntaxTheme,
  mark,
  followUp,
  isReplying,
  onLooksRight,
  onFollowUp,
  onCancelReply,
  onReply,
  onRemoveMessage,
  onUndo,
}: {
  ask: Ask;
  onPeek: () => void;
  onLook: (() => void) | undefined;
  content: RoundContent;
  history: ThreadHistory | undefined;
  diagramSource: string;
  isCurrentSource: boolean;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  mark: 'ok' | 'follow' | undefined;
  followUp: FollowUp | undefined;
  isReplying: boolean;
  onLooksRight: () => void;
  onFollowUp: () => void;
  onCancelReply: () => void;
  onReply: (body: string) => Promise<void>;
  onRemoveMessage: (messageId: string) => void;
  onUndo: () => void;
}) {
  const { part } = ask;
  const file = part.thread.file;
  const { chunks, place } = useAskChunks(ask, content, history);
  // The comment that started the thread, when it was sent in an earlier round.
  const earlier = part.thread.messages[0];
  const startedEarlier = earlier !== undefined && !part.sent.some((m) => m.id === earlier.id);
  const said = { syntaxTheme, rootId: earlier?.id, onDelete: onRemoveMessage };
  const known = viewIdsOf(diagramSource);
  const views = [
    ...lensViewsFor(diagramSource, file, place.range),
    ...part.replies.flatMap((reply) => viewsNamed(reply.body, known)),
  ].filter((id, i, all) => all.indexOf(id) === i);

  return (
    <article className="mx-auto max-w-[1180px] space-y-6 px-8 pb-28 pt-6">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${
            place.gone
              ? 'bg-github-danger/10 text-github-danger'
              : 'bg-github-bg-tertiary text-github-text-secondary'
          }`}
          title={place.gone ? 'These lines are gone; this is where they were' : undefined}
        >
          {place.text.split(' · ')[0]}
        </span>
        {onLook && (
          <button
            type="button"
            onClick={onLook}
            className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-[#a371f7] hover:bg-[#a371f7]/15"
          >
            <ScanSearch size={14} /> Look closer <Kbd>d</Kbd>
          </button>
        )}
      </header>

      <div className="space-y-3">
        {startedEarlier && (
          <Said
            who={isAgentStarted(part.thread) ? 'Agent, earlier' : 'You, earlier'}
            messages={[earlier]}
            {...said}
            muted
          />
        )}
        <Said who="You" messages={part.sent} {...said} />
        {part.replies.length > 0 && <Said who="Agent" messages={part.replies} {...said} />}
      </div>

      {chunks && chunks.length > 0 && (
        <Peekable onPeek={onPeek} hint={<Kbd>space</Kbd>}>
          <AskCode
            chunks={chunks}
            file={file}
            syntaxTheme={syntaxTheme}
            mark={place.gone ? undefined : place.range}
          />
        </Peekable>
      )}
      {views.length > 0 && diagramSource && (
        <section className="space-y-2">
          <Suspense fallback={null}>
            {views.slice(0, 2).map((viewId) => (
              <InlineDiagram
                key={viewId}
                source={diagramSource}
                viewId={viewId}
                isCurrent={isCurrentSource}
              />
            ))}
          </Suspense>
        </section>
      )}

      <Verdict
        mark={mark}
        followUp={followUp}
        isReplying={isReplying}
        onLooksRight={onLooksRight}
        onFollowUp={onFollowUp}
        onCancelReply={onCancelReply}
        onReply={onReply}
        onUndo={onUndo}
      />
    </article>
  );
}

function Said({
  who,
  messages,
  syntaxTheme,
  muted,
  rootId,
  onDelete,
}: {
  who: string;
  messages: DiffCommentMessage[];
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  muted?: boolean;
  /** The message that started the thread: deleting it deletes the thread. */
  rootId: string | undefined;
  onDelete: (messageId: string) => void;
}) {
  const agent = who.startsWith('Agent');
  return (
    <div
      className={`border-l-2 pl-3 ${agent ? 'border-[#a371f7]' : 'border-github-text-muted/40'} ${muted ? 'opacity-70' : ''}`}
    >
      <div
        className={`text-[10px] font-semibold uppercase tracking-wide ${agent ? PURPLE : 'text-github-text-muted'}`}
      >
        {who}
      </div>
      <div className={`${muted ? 'text-sm' : 'text-[15px]'} text-github-text-primary`}>
        {messages.map((message) => (
          <div key={message.id} className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
            </div>
            <DeleteButton
              label="Delete comment"
              question={message.id === rootId ? 'Delete the whole thread?' : 'Delete?'}
              onDelete={() => onDelete(message.id)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Your one bit on an ask: it looks right, or you follow up. Yours alone; the agent can't set it. */
function Verdict({
  mark,
  followUp,
  isReplying,
  onLooksRight,
  onFollowUp,
  onCancelReply,
  onReply,
  onUndo,
}: {
  mark: 'ok' | 'follow' | undefined;
  followUp: FollowUp | undefined;
  isReplying: boolean;
  onLooksRight: () => void;
  onFollowUp: () => void;
  onCancelReply: () => void;
  onReply: (body: string) => Promise<void>;
  onUndo: () => void;
}) {
  if (isReplying) {
    return (
      <div className="rounded-lg border border-github-warning/50 bg-github-bg-secondary p-3">
        <CommentForm
          embedded
          title="Follow up"
          submitLabel="Add follow-up"
          placeholder="What should change?"
          onSubmit={onReply}
          onCancel={onCancelReply}
        />
      </div>
    );
  }
  if (followUp) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-github-warning/40 bg-github-warning/5 px-4 py-3">
        <Reply size={16} className="mt-0.5 text-github-warning" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-github-text-primary">
            {followUp.round !== undefined
              ? `You followed up in Round ${followUp.round}`
              : 'Your follow-up'}
          </p>
          {followUp.messages.map((message) => (
            <div key={message.id} className="mt-1 text-sm text-github-text-secondary">
              {message.place && (
                <span className="font-mono text-[11px] text-github-text-muted">
                  {message.place}
                </span>
              )}
              <CommentBodyRenderer body={message.body} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (mark) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-github-accent/40 bg-github-accent/5 px-4 py-3">
        <Check size={16} className="text-github-accent" />
        <p className="flex-1 text-sm font-semibold text-github-text-primary">
          {mark === 'ok' ? 'Looks right' : 'Follow up'}
        </p>
        <button
          type="button"
          onClick={onUndo}
          className="flex items-center gap-1 text-xs text-github-text-secondary hover:text-github-text-primary"
        >
          <Undo2 size={12} /> Undo
        </button>
      </div>
    );
  }
  return (
    <div className="sticky bottom-4 z-10 flex items-center gap-2 rounded-xl border border-github-border bg-github-bg-primary/95 p-2 shadow-lg backdrop-blur">
      <button
        type="button"
        onClick={onLooksRight}
        className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-github-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
      >
        <Check size={15} /> Looks right <Kbd>y</Kbd>
      </button>
      <button
        type="button"
        onClick={onFollowUp}
        className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-github-border px-4 py-2 text-sm font-semibold text-github-text-primary hover:bg-github-bg-tertiary"
      >
        <Reply size={15} /> Follow up <Kbd>f</Kbd>
      </button>
    </div>
  );
}

/** Code that opens the whole file around it. Selecting text in it doesn't. */
export function Peekable({
  onPeek,
  hint,
  label,
  children,
}: {
  onPeek: () => void;
  hint?: ReactNode;
  label?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-github-text-secondary">{label}</span>
        <button
          type="button"
          onClick={onPeek}
          className="flex shrink-0 items-center gap-1.5 text-xs text-github-text-secondary hover:text-github-text-primary"
        >
          <Maximize2 size={12} /> Whole file {hint}
        </button>
      </div>
      <div
        className="cursor-zoom-in rounded-lg hover:ring-2 hover:ring-github-border"
        onClick={() => {
          if (window.getSelection()?.isCollapsed !== false) onPeek();
        }}
      >
        {children}
      </div>
    </div>
  );
}
