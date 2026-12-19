import {
  ArrowRight,
  Check,
  CircleDashed,
  Equal,
  GitCompare,
  MessageSquare,
  Maximize2,
  Reply,
  Send,
  Shapes,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { CommentThread, DiffChunk, DiffCommentMessage } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { useAskMarks } from '../hooks/useAskMarks';
import {
  diagramsAfter,
  diagramsAt,
  splitRounds,
  type AlsoChangedFile,
  type Round,
  type RoundChanges,
  type RoundContent,
  type RoundThread,
  type ThreadHistory,
} from '../hooks/useRounds';
import {
  askPlace,
  asksOf,
  contextChunk,
  focusChunks,
  lensViewsFor,
  nextOpen,
  viewsNamed,
  type Ask,
  type AskOutcome,
} from '../utils/askReview';
import { diagramChanges } from '../utils/diagramEvents';

import { AskCode } from './AskCode';
import { AskPeek } from './AskPeek';
import { CommentBodyRenderer } from './CommentBodyRenderer';
import { CommentForm } from './CommentForm';
import { ChangeTotals, Fact, plural, timeOf, useRoundChanges, viewIdsOf } from './RoundParts';
import type { AppearanceSettings } from './SettingsModal';

const InlineDiagram = lazy(() => import('../widgets/InlineDiagram'));

const PURPLE = 'text-[#a371f7]';

/** How each outcome reads, and its glyph. All of it is worked out from the code. */
const OUTCOMES: Record<AskOutcome, { icon: typeof Check; tone: string; short: string }> = {
  changed: { icon: GitCompare, tone: 'text-github-accent', short: 'changed' },
  unchanged: { icon: Equal, tone: 'text-github-text-muted', short: 'nothing changed' },
  removed: { icon: Trash2, tone: 'text-github-danger', short: 'lines removed' },
  silent: { icon: CircleDashed, tone: 'text-github-warning', short: 'no reply' },
  answered: { icon: MessageSquare, tone: 'text-github-text-secondary', short: 'answered' },
};

/** What the pane shows: an ask by its thread id, or 'also', 'diagrams' or 'done'. */
type Item = string;

type FollowUp = { kind: 'sent'; round: number; body: string } | { kind: 'draft'; body: string };

const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('input, textarea, select, [contenteditable="true"]') !== null;

const lastLine = (line: CommentThread['line']) => (Array.isArray(line) ? line[1] : line);

const hunkCount = (file: AlsoChangedFile) =>
  file.patch ? (file.patch.match(/^@@/gm) ?? []).length : file.chunks.length;

const firstLine = (messages: DiffCommentMessage[]) =>
  (messages[0]?.body ?? '').replace(/[`*_>#]/g, '').split('\n')[0] ?? '';

type Props = {
  n: number;
  threads: CommentThread[];
  rounds: Round[];
  histories: Record<string, ThreadHistory>;
  latestChanges: RoundChanges | null;
  changesBetween: (from: number, to?: number) => Promise<RoundChanges | null>;
  /** The diagrams as they are now. */
  diagramSource: string | undefined;
  alsoChanged: AlsoChangedFile[] | null;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  reviewKey: string;
  /** Where round `n`'s own diff comes from. */
  roundDiffUrl: (n: number) => string;
  onReply: (threadId: string, body: string) => Promise<void>;
  onWholeComment: (body: string) => Promise<void>;
  onSend: () => void;
  onLineComment: (file: string, line: number, body: string, code: string) => Promise<void>;
  onStep: (n: number | null) => void;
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
  const changes = useRoundChanges(content, props.changesBetween, props.latestChanges);
  const { markOf, setMark } = useAskMarks(reviewKey);

  // What you did after this round, worked out from your own messages: sent in a later round, or
  // written and waiting for the next send.
  const followUpOf = (threadId: string): FollowUp | undefined => {
    for (const later of split.contents.filter((c) => c.round.n > n)) {
      const part = [...later.general, ...later.threads].find(
        (p) => p.thread.id === threadId && p.sent.length > 0,
      );
      if (part) return { kind: 'sent', round: later.round.n, body: part.sent[0]?.body ?? '' };
    }
    const draft = split.drafts.find((d) => d.thread.id === threadId);
    if (draft) return { kind: 'draft', body: draft.sent.at(-1)?.body ?? '' };
    return undefined;
  };
  const isSettled = (id: string) => markOf(n, id) !== undefined || followUpOf(id) !== undefined;

  const after = content ? (diagramsAfter(content, diagramSource) ?? '') : '';
  const diagrams = useMemo(() => {
    if (!content || !after) return { views: [], modelChanged: false };
    const found = diagramChanges(diagramsAt(content.round) ?? '', after);
    return {
      views: [
        ...found.added.map((id) => ({ id, how: 'added' })),
        ...found.changed.map((id) => ({ id, how: 'changed' })),
      ],
      modelChanged: found.modelChanged,
    };
  }, [content, after]);
  const also = props.alsoChanged ?? [];

  const ids = asks.map((ask) => ask.part.thread.id);
  const items: Item[] = [
    ...ids,
    ...(also.length > 0 ? ['also' as const] : []),
    ...(diagrams.views.length > 0 ? ['diagrams' as const] : []),
    'done',
  ];

  // Opens on the first ask still open, or on the end card when they're all settled.
  const [selected, setSelected] = useState<Item | null>(null);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [peek, setPeek] = useState<Peek | null>(null);
  const [openedFor, setOpenedFor] = useState<number | null>(null);
  if (openedFor !== n && asks.length > 0) {
    setOpenedFor(n);
    setSelected(nextOpen(ids, isSettled, null) ?? 'done');
    setReplyingTo(null);
    setPeek(null);
  }
  const current: Item =
    selected !== null && items.includes(selected) ? selected : (items[0] ?? 'done');
  const currentAsk = asks.find((ask) => ask.part.thread.id === current);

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
  const canPeek = currentAsk !== undefined && currentAsk.part.thread.file !== GENERAL_THREAD_PATH;

  const keyState = { current, currentAsk, items, peek, canPeek };
  const keyRef = useRef(keyState);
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
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!content) return null;

  const settledCount = ids.filter(isSettled).length;
  const isLatest = !content.next;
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
          <RailSummary content={content} />
          <div className="px-3 pb-1 pt-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-github-text-muted">
                You asked
              </span>
              <Fact>
                {settledCount} of {asks.length} settled
              </Fact>
            </div>
            <div className="mt-1.5 flex gap-0.5" aria-hidden>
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
          {(also.length > 0 || diagrams.views.length > 0) && (
            <div className="space-y-0.5 border-t border-github-border px-1.5 py-2">
              {also.length > 0 && (
                <RailItem
                  isCurrent={current === 'also'}
                  onClick={() => go('also')}
                  icon={<Sparkles size={13} className="text-github-warning" />}
                  label="Also changed"
                  detail={`${plural(
                    also.reduce((sum, f) => sum + hunkCount(f), 0),
                    'change',
                  )} no ask explains`}
                />
              )}
              {diagrams.views.length > 0 && (
                <RailItem
                  isCurrent={current === 'diagrams'}
                  onClick={() => go('diagrams')}
                  icon={<Shapes size={13} className={PURPLE} />}
                  label="Diagrams"
                  detail={diagrams.views.map((v) => `${v.id} ${v.how}`).join(' · ')}
                />
              )}
            </div>
          )}
          <div className="space-y-0.5 border-t border-github-border px-1.5 py-2">
            <RailItem
              isCurrent={current === 'done'}
              onClick={() => go('done')}
              icon={<Check size={13} className="text-github-text-muted" />}
              label={isLatest ? 'Wrap up and send' : 'Wrap up'}
              detail={
                split.drafts.length > 0
                  ? `${plural(split.drafts.length, 'follow-up')} ready`
                  : 'whole-review comment'
              }
            />
          </div>
          <div className="space-y-0.5 px-4 pb-3 pt-1">
            <p>
              <Fact>
                Sent {timeOf(content.round.sentAt)}
                {content.next ? ` · closed ${timeOf(content.next.sentAt)}` : ' · latest'}
              </Fact>
            </p>
            <p>
              <ChangeTotals changes={changes} />
            </p>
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
              alsoHere={also
                .filter((f) => f.path === currentAsk.part.thread.file)
                .reduce((sum, f) => sum + hunkCount(f), 0)}
              onShowAlso={() => go('also')}
              onPeek={() => setPeek({ kind: 'ask' })}
              index={asks.indexOf(currentAsk)}
              total={asks.length}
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
              onUndo={() => setMark(n, currentAsk.part.thread.id, null)}
            />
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
            <DiagramsPane views={diagrams.views} source={after} isCurrent={isLatest} n={n} />
          )}
          {current === 'done' && (
            <DonePane
              content={content}
              asks={asks}
              isSettled={isSettled}
              drafts={split.drafts}
              onWholeComment={props.onWholeComment}
              onSend={props.onSend}
              onGo={go}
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
                'Changed, though none of your asks explains it'
              )
            }
            when={content.next ? `as Round ${n} closed` : 'as it is now'}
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
            onComment={(line, body, code) => props.onLineComment(peekFile, line, body, code)}
            onClose={() => setPeek(null)}
          />
        )}
      </div>
    </div>
  );
}

/** The agent's summary in two lines, opening to the whole of it. */
function RailSummary({ content }: { content: RoundContent }) {
  const [open, setOpen] = useState(false);
  const notes = content.round.notes ?? [];
  return (
    <div className="border-b border-github-border px-4 py-3">
      <div className="flex items-baseline justify-between">
        <span className={`text-[10px] font-semibold uppercase tracking-wide ${PURPLE}`}>
          Agent says
        </span>
        {notes.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="text-[11px] text-github-text-muted hover:text-github-text-primary"
          >
            {open ? 'less' : 'more'}
          </button>
        )}
      </div>
      {notes.length === 0 ? (
        <Fact>{content.next ? 'No summary for this round.' : 'No summary yet.'}</Fact>
      ) : (
        <div
          className={`border-l-2 border-[#a371f7] pl-2 text-[13px] leading-5 text-github-text-primary ${open ? '' : 'line-clamp-2'}`}
        >
          {notes.map((note) => (
            <CommentBodyRenderer key={note.at} body={note.body} />
          ))}
        </div>
      )}
    </div>
  );
}

function RailAsk({
  ask,
  index,
  n,
  history,
  isCurrent,
  mark,
  followUp,
  onClick,
}: {
  ask: Ask;
  index: number;
  n: number;
  history: ThreadHistory | undefined;
  isCurrent: boolean;
  mark: 'ok' | 'follow' | undefined;
  followUp: FollowUp | undefined;
  onClick: () => void;
}) {
  const { icon: Icon, tone, short } = OUTCOMES[ask.outcome];
  const place = askPlace(ask.part.thread.file, history, n, true);
  const settled = mark !== undefined || followUp !== undefined;
  const settledAs = followUp || mark === 'follow' ? 'follow' : 'ok';
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={isCurrent ? 'true' : undefined}
        className={`group flex w-full items-start gap-2 rounded-md px-2.5 text-left transition-colors ${
          settled ? 'py-1' : 'py-2'
        } ${
          isCurrent
            ? 'bg-github-bg-primary shadow-[inset_2px_0_var(--color-github-accent)] ring-1 ring-github-border'
            : 'hover:bg-github-bg-tertiary'
        }`}
      >
        <span className="mt-0.5 shrink-0" title={short}>
          {settled ? (
            settledAs === 'ok' ? (
              <Check size={13} className="text-github-accent" />
            ) : (
              <Reply size={13} className="text-github-warning" />
            )
          ) : (
            <Icon size={13} className={tone} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={`block text-[13px] leading-[18px] ${
              settled ? 'truncate text-github-text-muted' : 'line-clamp-2 text-github-text-primary'
            }`}
          >
            <span className="mr-1 text-github-text-muted">{index + 1}.</span>
            {firstLine(ask.part.sent)}
          </span>
          {!settled && (
            <span className="mt-0.5 block truncate font-mono text-[10.5px] text-github-text-muted">
              {place.gone ? place.text.split(' · ')[0] : place.text}
              <span className={`ml-1.5 ${tone}`}>· {short}</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function RailItem({
  isCurrent,
  onClick,
  icon,
  label,
  detail,
}: {
  isCurrent: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={isCurrent ? 'true' : undefined}
      className={`flex w-full items-start gap-2 rounded-md px-2.5 py-1.5 text-left ${
        isCurrent
          ? 'bg-github-bg-primary shadow-[inset_2px_0_var(--color-github-accent)] ring-1 ring-github-border'
          : 'hover:bg-github-bg-tertiary'
      }`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-github-text-primary">{label}</span>
        <span className="block truncate text-[11px] text-github-text-muted">{detail}</span>
      </span>
    </button>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-github-border bg-github-bg-primary px-1 font-mono text-[10px] leading-4 text-github-text-secondary">
      {children}
    </kbd>
  );
}

function KeyHints() {
  return (
    <div className="flex flex-wrap gap-x-2.5 gap-y-1 border-t border-github-border px-4 py-2 text-[10.5px] text-github-text-muted">
      <span>
        <Kbd>j</Kbd> <Kbd>k</Kbd> move
      </span>
      <span>
        <Kbd>y</Kbd> looks right
      </span>
      <span>
        <Kbd>f</Kbd> follow up
      </span>
      <span>
        <Kbd>space</Kbd> whole file
      </span>
      <span>
        <Kbd>[</Kbd> <Kbd>]</Kbd> rounds
      </span>
    </div>
  );
}

/** The outcome in one big line, from the code. */
function OutcomeLine({ ask, file }: { ask: Ask; file: string }) {
  const { icon: Icon, tone } = OUTCOMES[ask.outcome];
  const text: Record<AskOutcome, ReactNode> = {
    changed: (
      <>
        Changed{' '}
        <span className="font-mono text-base">
          <span className="text-github-accent">+{ask.added}</span>{' '}
          <span className="text-github-danger">−{ask.removed}</span>
        </span>{' '}
        <span className="text-github-text-secondary">near your lines in {file}</span>
      </>
    ),
    unchanged: (
      <>
        Nothing changed{' '}
        <span className="text-github-text-secondary">in the code near your lines</span>
      </>
    ),
    removed: (
      <>
        Lines removed <span className="text-github-text-secondary">· nothing replaces them</span>
      </>
    ),
    silent: (
      <>
        No reply <span className="text-github-text-secondary">and nothing changed near it</span>
      </>
    ),
    answered: (
      <>
        Answered in words <span className="text-github-text-secondary">· no code to check</span>
      </>
    ),
  };
  return (
    <div className="flex items-center gap-3" title="Worked out by difit from the code">
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-full bg-github-bg-tertiary ${tone}`}
      >
        <Icon size={16} />
      </span>
      <p className="text-lg font-semibold text-github-text-primary">{text[ask.outcome]}</p>
    </div>
  );
}

function Said({
  who,
  messages,
  muted,
}: {
  who: string;
  messages: DiffCommentMessage[];
  muted?: boolean;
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
          <CommentBodyRenderer key={message.id} body={message.body} />
        ))}
      </div>
    </div>
  );
}

/** The code for an ask: the round's change near it, or its lines as they stood. */
function useAskChunks(ask: Ask, content: RoundContent, history: ThreadHistory | undefined) {
  const n = content.round.n;
  const file = ask.part.thread.file;
  const place = askPlace(file, history, n);
  const segment = history?.segments.find((s) => s.round === n);
  const [standing, setStanding] = useState<DiffChunk[] | null>(null);
  const needsText =
    ask.outcome === 'unchanged' || (ask.outcome === 'silent' && file !== GENERAL_THREAD_PATH);
  const ref = content.next?.snapshot ?? 'working';
  const start = place.range?.start;
  const end = place.range?.end;
  useEffect(() => {
    if (!needsText || start === undefined || end === undefined) return;
    let cancelled = false;
    void fetch(`/api/blob/${encodeURIComponent(file)}?ref=${encodeURIComponent(ref)}`)
      .then((response) => (response.ok ? response.text() : null))
      .then((text) => {
        if (!cancelled && text !== null) setStanding([contextChunk(text, { start, end })]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [needsText, file, ref, start, end]);
  if (segment?.chunks && segment.chunks.length > 0) {
    return { chunks: focusChunks(segment.chunks, segment.patch), place };
  }
  return { chunks: needsText ? standing : null, place };
}

function AskPane({
  ask,
  alsoHere,
  onShowAlso,
  onPeek,
  index,
  total,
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
  onUndo,
}: {
  ask: Ask;
  /** Changes in the same file this round that no ask explains. */
  alsoHere: number;
  onShowAlso: () => void;
  onPeek: () => void;
  index: number;
  total: number;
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
  onUndo: () => void;
}) {
  const { part } = ask;
  const n = content.round.n;
  const file = part.thread.file;
  const { chunks, place } = useAskChunks(ask, content, history);
  // The comment that started the thread, when it was sent in an earlier round.
  const earlier = part.thread.messages[0];
  const startedEarlier = earlier !== undefined && !part.sent.some((m) => m.id === earlier.id);
  const known = viewIdsOf(diagramSource);
  const views = [
    ...lensViewsFor(diagramSource, file, place.range),
    ...part.replies.flatMap((reply) => viewsNamed(reply.body, known)),
  ].filter((id, i, all) => all.indexOf(id) === i);
  const label = isCurrentSource ? undefined : `as Round ${n} closed`;

  return (
    <article className="mx-auto max-w-[1180px] space-y-6 px-8 pb-28 pt-6">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-semibold text-github-text-muted">
          Ask {index + 1} of {total}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${
            place.gone
              ? 'bg-github-danger/10 text-github-danger'
              : 'bg-github-bg-tertiary text-github-text-secondary'
          }`}
          title={place.gone ? 'These lines are gone; this is where they were' : undefined}
        >
          {place.text}
        </span>
      </header>

      <div className="space-y-3">
        {startedEarlier && <Said who="You, earlier" messages={[earlier]} muted />}
        <Said who="You asked" messages={part.sent} />
        {part.replies.length > 0 ? (
          <Said who="Agent replied" messages={part.replies} />
        ) : (
          <Fact>The agent did not reply to this in Round {n}.</Fact>
        )}
      </div>

      <div className="border-t border-github-border pt-5">
        <OutcomeLine ask={ask} file={file.split('/').at(-1) ?? file} />
        {alsoHere > 0 && ask.outcome !== 'changed' && (
          <button
            type="button"
            onClick={onShowAlso}
            className="ml-11 mt-1 flex items-center gap-1.5 text-left text-xs text-github-warning hover:underline"
          >
            <Sparkles size={12} />
            Round {n} did change {file.split('/').at(-1)} elsewhere: {plural(alsoHere, 'change')} no
            ask explains
            <ArrowRight size={12} />
          </button>
        )}
      </div>

      {chunks && chunks.length > 0 && (
        <Peekable onPeek={onPeek} hint={<Kbd>space</Kbd>}>
          <AskCode
            chunks={chunks}
            file={file}
            syntaxTheme={syntaxTheme}
            mark={place.gone ? undefined : place.range}
            gone={place.gone}
          />
        </Peekable>
      )}
      {ask.outcome === 'unchanged' && chunks && (
        <Fact>
          {content.next
            ? `Your lines as they stood when Round ${n} closed.`
            : 'Your lines as they are now.'}
        </Fact>
      )}

      {views.length > 0 && diagramSource && (
        <section className="space-y-2">
          <Fact>
            {lensViewsFor(diagramSource, file, place.range).length > 0
              ? 'A diagram explains these lines'
              : 'The reply names a diagram'}
          </Fact>
          <Suspense fallback={null}>
            {views.slice(0, 2).map((viewId) => (
              <InlineDiagram
                key={viewId}
                source={diagramSource}
                viewId={viewId}
                label={label}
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
          title="Follow up · goes with your next send"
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
            {followUp.kind === 'sent'
              ? `You followed up in Round ${followUp.round}`
              : 'Your follow-up · goes with the next send'}
          </p>
          <div className="text-sm text-github-text-secondary">
            <CommentBodyRenderer body={followUp.body} />
          </div>
        </div>
      </div>
    );
  }
  if (mark) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-github-accent/40 bg-github-accent/5 px-4 py-3">
        <Check size={16} className="text-github-accent" />
        <p className="flex-1 text-sm font-semibold text-github-text-primary">
          {mark === 'ok' ? 'You marked this as looking right' : 'You meant to follow up'}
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
function Peekable({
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
          <Maximize2 size={12} /> See the whole file {hint}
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

function AlsoPane({
  files,
  syntaxTheme,
  n,
  onPeek,
}: {
  files: AlsoChangedFile[];
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  n: number;
  onPeek: (file: string) => void;
}) {
  return (
    <article className="mx-auto max-w-[1180px] space-y-5 px-8 pb-16 pt-6">
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-github-text-primary">
          <Sparkles size={16} className="text-github-warning" /> Also changed in Round {n}
        </h2>
        <Fact>Changes none of your asks explains. Worth a look: nobody asked for them.</Fact>
      </header>
      {files.map((file) => (
        <Peekable key={file.path} label={file.path} onPeek={() => onPeek(file.path)}>
          <AskCode
            chunks={file.patch ? focusChunks(file.chunks, file.patch) : file.chunks}
            file={file.path}
            syntaxTheme={syntaxTheme}
          />
        </Peekable>
      ))}
    </article>
  );
}

function DiagramsPane({
  views,
  source,
  isCurrent,
  n,
}: {
  views: { id: string; how: string }[];
  source: string;
  isCurrent: boolean;
  n: number;
}) {
  return (
    <article className="mx-auto max-w-[1180px] space-y-5 px-8 pb-16 pt-6">
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-github-text-primary">
          <Shapes size={16} className={PURPLE} /> Diagrams in Round {n}
        </h2>
        <Fact>Views the round added or changed{isCurrent ? '' : `, as Round ${n} closed`}.</Fact>
      </header>
      <Suspense fallback={null}>
        {views.map((view) => (
          <div key={view.id} className="space-y-1">
            <Fact>
              {view.id} · {view.how}
            </Fact>
            <InlineDiagram
              source={source}
              viewId={view.id}
              label={isCurrent ? undefined : `as Round ${n} closed`}
              isCurrent={isCurrent}
            />
          </div>
        ))}
      </Suspense>
    </article>
  );
}

/** The end of the round: inbox zero, what goes with the next send, and the whole-review box. */
function DonePane({
  content,
  asks,
  isSettled,
  drafts,
  isNextLatest,
  onWholeComment,
  onSend,
  onGo,
  nextRound,
  onStep,
}: {
  content: RoundContent;
  asks: Ask[];
  isSettled: (id: string) => boolean;
  drafts: RoundThread[];
  isNextLatest: boolean;
  onWholeComment: (body: string) => Promise<void>;
  onSend: () => void;
  onGo: (item: Item) => void;
  nextRound: Round | undefined;
  onStep: (n: number | null) => void;
}) {
  const [composing, onCompose] = useState(false);
  const n = content.round.n;
  const followUps = drafts.length;
  // The send that closed this round is still with the agent: say so once, with no status.
  const waiting = isNextLatest && (nextRound?.notes?.length ?? 0) === 0;
  const open = asks.filter((ask) => !isSettled(ask.part.thread.id));
  const done = open.length === 0;
  return (
    <div className="flex min-h-full items-start justify-center px-8 py-16">
      <div className="w-full max-w-xl space-y-6">
        <div className="text-center">
          <div
            className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${
              done
                ? 'bg-github-accent/15 text-github-accent'
                : 'bg-github-bg-tertiary text-github-text-muted'
            }`}
          >
            {done ? <Check size={28} /> : <CircleDashed size={28} />}
          </div>
          <h2 className="text-2xl font-semibold text-github-text-primary">
            {done ? `Round ${n} reviewed` : `${plural(open.length, 'ask')} still open`}
          </h2>
          <p className="mt-1 text-sm text-github-text-secondary">
            {followUps > 0
              ? `${plural(followUps, 'follow-up')} ready to send`
              : waiting && nextRound
                ? `Sent at ${timeOf(nextRound.sentAt)}. Round ${nextRound.n} opens here when the agent is done.`
                : content.next
                  ? `Closed by your send at ${timeOf(content.next.sentAt)}.`
                  : done
                    ? 'Nothing to follow up.'
                    : `Settle them to finish Round ${n}.`}
          </p>
        </div>

        {!done && (
          <ul className="space-y-1">
            {open.map((ask) => (
              <li key={ask.part.thread.id}>
                <button
                  type="button"
                  onClick={() => onGo(ask.part.thread.id)}
                  className="flex w-full items-center gap-2 rounded-md border border-github-border px-3 py-2 text-left text-sm text-github-text-primary hover:border-github-accent"
                >
                  <span className="min-w-0 flex-1 truncate">{firstLine(ask.part.sent)}</span>
                  <ArrowRight size={14} className="text-github-text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {followUps > 0 && (
          <ul className="space-y-1 rounded-lg border border-github-border p-2">
            <li className="px-1 text-[11px] font-semibold uppercase tracking-wide text-github-text-muted">
              Goes with the send
            </li>
            {drafts.map((draft) => (
              <li key={draft.thread.id} className="flex gap-2 px-1 text-sm">
                <Reply size={13} className="mt-1 shrink-0 text-github-warning" />
                <span className="min-w-0 flex-1 truncate text-github-text-primary">
                  {firstLine(draft.sent.slice(-1))}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-github-text-muted">
                  {draft.thread.file === GENERAL_THREAD_PATH
                    ? 'whole review'
                    : draft.thread.file.split('/').at(-1)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {followUps > 0 && (
          <button
            type="button"
            onClick={onSend}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-github-accent px-4 py-3 text-base font-semibold text-white shadow-sm hover:opacity-90"
          >
            <Send size={16} /> Send to agent
            <span className="ml-1 rounded bg-white/20 px-1.5 font-mono text-xs">⌘↵</span>
          </button>
        )}
        {nextRound && !waiting && (
          <button
            type="button"
            onClick={() => onStep(nextRound.n)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-github-border px-4 py-2.5 text-sm font-semibold text-github-text-primary hover:bg-github-bg-tertiary"
          >
            On to Round {nextRound.n} <ArrowRight size={14} /> <Kbd>]</Kbd>
          </button>
        )}

        <div className="rounded-lg border border-github-border bg-github-bg-secondary">
          {composing ? (
            <div className="p-3">
              <CommentForm
                embedded
                title="On the whole review · goes with your next send"
                submitLabel="Add comment"
                placeholder="Anything that isn't about one line…"
                onSubmit={async (body) => {
                  await onWholeComment(body);
                  onCompose(false);
                }}
                onCancel={() => onCompose(false)}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onCompose(true)}
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-github-text-secondary hover:text-github-text-primary"
            >
              <MessageSquare size={14} />
              <span className="flex-1">Comment on the whole review…</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
