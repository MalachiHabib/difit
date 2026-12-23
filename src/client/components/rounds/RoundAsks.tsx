import type { Round } from '../../../review/model';
import {
  diagramsAfter,
  diagramsAt,
  splitRounds,
  type AlsoChangedFile,
  type ThreadHistory,
} from '../../utils/rounds';
import { WHOLE_REVIEW } from '../../../review/comments';
import type { CommentThread } from '../../types';
import { Check, MessageSquare, Shapes, Sparkles } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { LookContext } from '../../contexts/LookContext';
import { useAskMarks } from '../../hooks/useAskMarks';
import { askPlace, asksOf, followUpOn, nextOpen } from '../../utils/askReview';
import { diagramChanges } from '../../utils/diagramEvents';

import { AskPane } from './AskPane';
import { AskPeek } from './AskPeek';
import { CommentBodyRenderer } from '../comments/CommentBodyRenderer';
import { AlsoPane, DiagramsPane, DonePane, type OpenAsk } from './RoundPanes';
import { PURPLE } from './RoundParts';
import { KeyHints, RailAsk, RailItem } from './RoundRail';
import type { AppearanceSettings } from '../../utils/appearanceSettings';

/** What the pane shows: an ask by its thread id, or 'agent', 'also', 'diagrams' or 'done'. */
type Item = string;

/** Typing, or on a control that has its own use for the keys. */
const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('input, textarea, select, [contenteditable="true"], [data-own-keys]') !== null;

const lastLine = (line: CommentThread['line']) => (Array.isArray(line) ? line[1] : line);

type Props = {
  n: number;
  threads: CommentThread[];
  rounds: Round[];
  histories: Record<string, ThreadHistory>;
  /** The diagrams as they are now. */
  diagramSource: string | undefined;
  alsoChanged: AlsoChangedFile[] | null;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  reviewKey: string;
  /** Where round `n`'s own diff comes from. */
  roundDiffUrl: (n: number) => string;
  onReply: (threadId: string, body: string) => Promise<void>;
  /** Deletes a message, or its whole thread when it's the first one. */
  onRemoveMessage: (threadId: string, messageId: string) => void;
  /** Draws a whole thread, to read and reply to. */
  renderThread: (thread: CommentThread) => ReactNode;
  /** An ask, or another item, to open on, once. */
  focus: string | null;
  onFocused: () => void;
  /** Adds a comment on a line and gives its id. */
  onLineComment: (file: string, line: number, body: string, code: string) => Promise<string>;
  onStep: (n: number | null) => void;
  /** Opens an ask in another round. */
  onOpenAsk: (n: number, threadId: string) => void;
  /** Changes whenever the code or the commit request does. */
  commitVersion: string;
};

/** What the peek shows: the focused ask's file, or a file the round also changed. */
type Peek = { kind: 'ask' } | { kind: 'also'; file: string };

/**
 * A round, one ask at a time: a slim index of the comments you sent, and the one in focus with
 * the agent's reply and what the code shows. Each ask is yours to settle, like an inbox.
 */
export function RoundAsks(props: Props) {
  const { n, threads, rounds, histories, diagramSource, reviewKey } = props;
  const split = useMemo(() => splitRounds(threads, rounds), [threads, rounds]);
  const content = split.contents.find((c) => c.round.n === n);
  const asks = useMemo(() => (content ? asksOf(content, histories) : []), [content, histories]);
  const { markOf, setMark, linkComment, isLinked } = useAskMarks(reviewKey);

  const followUpOf = (threadId: string, round = n) =>
    followUpOn(threadId, round, split, (commentId) => isLinked(commentId, round, threadId));
  const isSettled = (id: string, round = n) =>
    markOf(round, id) !== undefined || followUpOf(id, round) !== undefined;

  const after = content ? (diagramsAfter(content, diagramSource) ?? '') : '';
  const diagrams = useMemo(() => {
    if (!content || !after) return [];
    const found = diagramChanges(diagramsAt(content.round) ?? '', after);
    return [
      ...found.added.map((id) => ({ id, how: 'added' })),
      ...found.changed.map((id) => ({ id, how: 'changed' })),
    ];
  }, [content, after]);
  const also = props.alsoChanged ?? [];
  const fromAgent = content?.fromAgent ?? [];

  const ids = asks.map((ask) => ask.part.thread.id);
  const items: Item[] = [
    ...ids,
    ...(fromAgent.length > 0 ? ['agent' as const] : []),
    ...(also.length > 0 ? ['also' as const] : []),
    ...(diagrams.length > 0 ? ['diagrams' as const] : []),
    'done',
  ];

  // Opens on the first ask still open, or on the end card when they're all settled.
  const [selected, setSelected] = useState<Item | null>(null);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [peek, setPeek] = useState<Peek | null>(null);
  const [openedFor, setOpenedFor] = useState<number | null>(null);
  if (openedFor !== n && asks.length > 0) {
    setOpenedFor(n);
    setSelected(nextOpen(ids, (id) => isSettled(id), null) ?? 'done');
    setReplyingTo(null);
    setPeek(null);
  }
  const current: Item =
    selected !== null && items.includes(selected) ? selected : (items[0] ?? 'done');
  const currentAsk = asks.find((ask) => ask.part.thread.id === current);

  const { focus, onFocused } = props;
  useEffect(() => {
    if (focus === null) return;
    setSelected(focus);
    setReplyingTo(null);
    setPeek(null);
    onFocused();
  }, [focus, onFocused]);

  const pane = useRef<HTMLDivElement>(null);
  const go = (item: Item) => {
    setSelected(item);
    setReplyingTo(null);
    setPeek(null);
    pane.current?.scrollTo({ top: 0 });
  };
  const advance = (from: string) => {
    const next = nextOpen(ids, (id) => id === from || isSettled(id), from);
    go(next ?? 'done');
  };
  const looksRight = (id: string) => {
    setMark(n, id, 'ok');
    advance(id);
  };
  const followUp = (id: string) => {
    setSelected(id);
    setReplyingTo(id);
  };
  const canPeek = currentAsk !== undefined && currentAsk.part.thread.file !== WHOLE_REVIEW;

  const keyState = { current, currentAsk, items, peek, canPeek };
  const keyRef = useRef(keyState);
  const lookRef = useRef<(() => void) | undefined>(undefined);
  keyRef.current = keyState;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const {
        current: at,
        currentAsk: ask,
        items: list,
        peek: open,
        canPeek: can,
      } = keyRef.current;
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      // Space opens the whole file around the ask; Space or Esc puts it away.
      if (open) {
        if (event.key === ' ' || event.key === 'Escape') {
          event.preventDefault();
          setPeek(null);
        }
        return;
      }
      if (event.key === ' ' && can) {
        event.preventDefault();
        setPeek({ kind: 'ask' });
        return;
      }
      const index = list.indexOf(at);
      const move = (offset: number) => {
        const next = list[index + offset];
        if (next !== undefined) go(next);
      };
      const actions: Record<string, () => void> = {
        j: () => move(1),
        k: () => move(-1),
        y: () => ask && looksRight(ask.part.thread.id),
        f: () => ask && followUp(ask.part.thread.id),
        d: () => lookRef.current?.(),
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Where the focused ask's lines are now. Lines that are gone have nothing to look at.
  const openLook = useContext(LookContext);
  const askHistory = currentAsk && histories[currentAsk.part.thread.id];
  const look =
    openLook && currentAsk && canPeek && askHistory && askHistory.removedIn === undefined
      ? () =>
          openLook({
            file: currentAsk.part.thread.file,
            start: askHistory.start,
            end: askHistory.end,
          })
      : undefined;
  lookRef.current = look;

  if (!content) return null;

  const settledCount = ids.filter((id) => isSettled(id)).length;
  const isLatest = !content.next;
  // The latest round ends the review, so it also answers for what earlier rounds left open.
  const openAsks: OpenAsk[] = split.contents
    .filter((c) => c.round.n === n || (isLatest && c.round.n < n))
    .flatMap((c) =>
      asksOf(c, histories)
        .filter((ask) => !isSettled(ask.part.thread.id, c.round.n))
        .map((ask) => ({ n: c.round.n, ask })),
    );
  const peekAsk = peek?.kind === 'ask' ? currentAsk : undefined;
  const peekFile = peek?.kind === 'also' ? peek.file : peekAsk?.part.thread.file;
  const peekPlace =
    peekAsk && askPlace(peekAsk.part.thread.file, histories[peekAsk.part.thread.id], n);

  return (
    <div className="flex min-h-0 flex-1">
      <aside
        aria-label={`Round ${n} asks`}
        className="flex w-[248px] shrink-0 flex-col border-r border-github-border bg-github-bg-secondary"
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="px-3 pb-1 pt-3">
            <div
              role="img"
              aria-label={`${settledCount} of ${asks.length} settled`}
              className="flex gap-0.5"
            >
              {asks.map((ask) => (
                <span
                  key={ask.part.thread.id}
                  className={`h-1 flex-1 rounded-full ${isSettled(ask.part.thread.id) ? 'bg-github-accent' : 'bg-github-border'}`}
                />
              ))}
            </div>
          </div>
          <ol className="space-y-0.5 px-1.5 pb-2">
            {asks.map((ask, index) => (
              <RailAsk
                key={ask.part.thread.id}
                ask={ask}
                index={index}
                n={n}
                history={histories[ask.part.thread.id]}
                isCurrent={current === ask.part.thread.id}
                mark={markOf(n, ask.part.thread.id)}
                followUp={followUpOf(ask.part.thread.id)}
                onClick={() => go(ask.part.thread.id)}
              />
            ))}
          </ol>
          {(fromAgent.length > 0 || also.length > 0 || diagrams.length > 0) && (
            <div className="space-y-0.5 border-t border-github-border px-1.5 py-2">
              {fromAgent.length > 0 && (
                <RailItem
                  isCurrent={current === 'agent'}
                  onClick={() => go('agent')}
                  icon={<MessageSquare size={13} className={PURPLE} />}
                  label="From the agent"
                />
              )}
              {also.length > 0 && (
                <RailItem
                  isCurrent={current === 'also'}
                  onClick={() => go('also')}
                  icon={<Sparkles size={13} className="text-github-warning" />}
                  label="Also changed"
                />
              )}
              {diagrams.length > 0 && (
                <RailItem
                  isCurrent={current === 'diagrams'}
                  onClick={() => go('diagrams')}
                  icon={<Shapes size={13} className={PURPLE} />}
                  label="Diagrams"
                />
              )}
            </div>
          )}
          <div className="space-y-0.5 border-t border-github-border px-1.5 py-2">
            <RailItem
              isCurrent={current === 'done'}
              onClick={() => go('done')}
              icon={<Check size={13} className="text-github-text-muted" />}
              label="Wrap up"
            />
          </div>
        </div>
        <KeyHints />
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <div ref={pane} className="min-h-0 flex-1 overflow-y-auto bg-github-bg-primary">
          {currentAsk && (
            <AskPane
              key={`${n}:${currentAsk.part.thread.id}`}
              ask={currentAsk}
              onPeek={() => setPeek({ kind: 'ask' })}
              onLook={look}
              content={content}
              history={histories[currentAsk.part.thread.id]}
              diagramSource={after}
              isCurrentSource={isLatest}
              syntaxTheme={props.syntaxTheme}
              mark={markOf(n, currentAsk.part.thread.id)}
              followUp={followUpOf(currentAsk.part.thread.id)}
              isReplying={replyingTo === currentAsk.part.thread.id}
              onLooksRight={() => looksRight(currentAsk.part.thread.id)}
              onFollowUp={() => followUp(currentAsk.part.thread.id)}
              onCancelReply={() => setReplyingTo(null)}
              onReply={async (body) => {
                const id = currentAsk.part.thread.id;
                await props.onReply(id, body);
                setMark(n, id, 'follow');
                advance(id);
              }}
              onRemoveMessage={(id) => props.onRemoveMessage(currentAsk.part.thread.id, id)}
              onUndo={() => setMark(n, currentAsk.part.thread.id, null)}
            />
          )}
          {current === 'agent' && (
            <article className="mx-auto max-w-[1180px] space-y-5 px-8 pb-16 pt-6">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-github-text-primary">
                <MessageSquare size={16} className={PURPLE} /> From the agent
              </h2>
              {fromAgent.map(props.renderThread)}
            </article>
          )}
          {current === 'also' && (
            <AlsoPane
              files={also}
              syntaxTheme={props.syntaxTheme}
              n={n}
              onPeek={(file) => setPeek({ kind: 'also', file })}
            />
          )}
          {current === 'diagrams' && (
            <DiagramsPane views={diagrams} source={after} isCurrent={isLatest} n={n} />
          )}
          {current === 'done' && (
            <DonePane
              content={content}
              open={openAsks}
              onOpen={(round, id) => (round === n ? go(id) : props.onOpenAsk(round, id))}
              canFinish={
                isLatest &&
                content.round.doneAt !== undefined &&
                openAsks.length === 0 &&
                split.drafts.length === 0
              }
              commitVersion={props.commitVersion}
              nextRound={rounds.find((r) => r.n === n + 1)}
              isNextLatest={rounds.at(-1)?.n === n + 1}
              onStep={props.onStep}
            />
          )}
        </div>
        {peek && peekFile && (
          <AskPeek
            key={peekFile}
            file={peekFile}
            title={
              peekAsk ? (
                <CommentBodyRenderer body={peekAsk.part.sent.map((m) => m.body).join('\n\n')} />
              ) : (
                'Also changed'
              )
            }
            at={content.next?.snapshot ?? 'working'}
            roundDiffUrl={props.roundDiffUrl(n)}
            mark={peekPlace?.range}
            gone={peekPlace?.gone}
            drafts={split.drafts
              .filter((d) => d.thread.file === peekFile && d.thread.side !== 'old')
              .map((d) => ({
                id: d.thread.id,
                line: histories[d.thread.id]?.end ?? lastLine(d.thread.line),
                body: d.sent.at(-1)?.body ?? '',
              }))}
            syntaxTheme={props.syntaxTheme}
            onComment={async (line, body, code) => {
              const id = await props.onLineComment(peekFile, line, body, code);
              if (peekAsk) linkComment(id, n, peekAsk.part.thread.id);
            }}
            onClose={() => setPeek(null)}
          />
        )}
      </div>
    </div>
  );
}
