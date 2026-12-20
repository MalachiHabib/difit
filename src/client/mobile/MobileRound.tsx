import { Check, ChevronRight, ScanSearch } from 'lucide-react';
import { lazy, Suspense, useContext, useMemo, useState, type ReactNode } from 'react';

import type { DiffChunk } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { CommentBodyRenderer } from '../components/CommentBodyRenderer';
import { commitHeading, CommitSteps } from '../components/CommitSteps';
import { viewIdsOf } from '../components/RoundParts';
import { useAskChunks } from '../components/RoundAsks';
import { LookContext } from '../contexts/LookContext';
import type { useAskMarks } from '../hooks/useAskMarks';
import { useCommit } from '../hooks/useCommit';
import {
  diagramsAfter,
  splitRounds,
  type RoundContent,
  type ThreadHistory,
} from '../hooks/useRounds';
import {
  asksOf,
  focusChunks,
  followUpOn,
  nextOpen,
  viewsNamed,
  type Ask,
  type FollowUp,
} from '../utils/askReview';

import type { MobileReviewProps } from './types';
import { BigButton, BigText, Block, CodeLines, Screen, Sheet, type SyntaxTheme } from './ui';

export type MobileRoundProps = MobileReviewProps & {
  n: number;
  /** Your marks on the asks, shared with home. */
  marks: ReturnType<typeof useAskMarks>;
  onBack: () => void;
  /** The Send button, when there's anything to send. */
  send: ReactNode;
};

const InlineDiagram = lazy(() => import('../widgets/InlineDiagram'));

const firstLine = (body: string) => body.replace(/[`*_>#]/g, '').split('\n')[0] ?? '';

/** A round on a phone: one ask fills the screen, and the last page wraps the round up. */
export function MobileRound(props: MobileRoundProps) {
  const { n, threads, rounds, histories, marks, onBack } = props;
  const { markOf, setMark, isLinked } = marks;
  const split = useMemo(() => splitRounds(threads, rounds), [threads, rounds]);
  const content = split.contents.find((c) => c.round.n === n);
  const asks = useMemo(() => (content ? asksOf(content, histories) : []), [content, histories]);
  const ids = asks.map((ask) => ask.part.thread.id);

  const followUpOf = (id: string, round = n) =>
    followUpOn(id, round, split, (commentId) => isLinked(commentId, round, id));
  const isSettled = (id: string, round = n) =>
    markOf(round, id) !== undefined || followUpOf(id, round) !== undefined;

  // Opens on the first ask still open, or on the last page when they're all settled.
  const [at, setAt] = useState<number | null>(null);
  const [replying, setReplying] = useState(false);
  const last = ids.length;
  const firstOpen = nextOpen(ids, (id) => isSettled(id), null);
  const page = Math.min(at ?? (firstOpen === null ? last : ids.indexOf(firstOpen)), last);
  const go = (index: number) => {
    setAt(index);
    setReplying(false);
  };
  const advance = (from: string) => {
    const next = nextOpen(ids, (id) => id === from || isSettled(id), from);
    go(next === null ? last : ids.indexOf(next));
  };

  const isLatest = content !== undefined && !content.next;
  // The latest round also answers for what earlier rounds left open.
  const openEarlier = split.contents
    .filter((c) => isLatest && c.round.n < n)
    .flatMap((c) =>
      asksOf(c, histories)
        .filter((ask) => !isSettled(ask.part.thread.id, c.round.n))
        .map((ask) => ({ ask, n: c.round.n })),
    );
  const canFinish =
    isLatest &&
    content.round.doneAt !== undefined &&
    openEarlier.length === 0 &&
    ids.every((id) => isSettled(id)) &&
    split.drafts.length === 0;
  const commit = useCommit(canFinish, props.commitVersion);

  if (!content) {
    return (
      <Screen title={`Round ${n}`} onBack={onBack}>
        {null}
      </Screen>
    );
  }

  const ask = asks[page];
  if (ask) {
    const id = ask.part.thread.id;
    const mark = markOf(n, id);
    const followUp = followUpOf(id);
    const isOpen = mark === undefined && followUp === undefined;
    return (
      <Screen
        title={`Round ${n}`}
        subtitle={`${page + 1} of ${asks.length}`}
        // The list is how you get to any other ask.
        onBack={() => go(last)}
        footer={
          isOpen ? (
            <div className="flex gap-2">
              <BigButton onClick={() => setReplying(true)}>Follow up</BigButton>
              <BigButton
                tone="main"
                onClick={() => {
                  setMark(n, id, 'ok');
                  advance(id);
                }}
              >
                Looks right
              </BigButton>
            </div>
          ) : (
            <div className="flex gap-2">
              {mark !== undefined && followUp === undefined && (
                <BigButton onClick={() => setMark(n, id, null)}>Undo</BigButton>
              )}
              <BigButton tone="main" onClick={() => go(page + 1)}>
                Next
              </BigButton>
            </div>
          )
        }
      >
        <AskPage
          key={id}
          ask={ask}
          content={content}
          history={histories[id]}
          syntaxTheme={props.syntaxTheme}
          followUp={followUp}
          diagrams={diagramsAfter(content, props.diagramSource)}
          isLatest={isLatest}
        />
        {replying && (
          <FollowUpSheet
            onClose={() => setReplying(false)}
            onAdd={(body) => {
              props.onReply(id, body);
              setMark(n, id, 'follow');
              advance(id);
            }}
          />
        )}
      </Screen>
    );
  }

  const also = props.alsoChanged ?? [];
  const heading = commit.state && commitHeading(commit.state);
  return (
    <Screen
      title={`Round ${n}`}
      onBack={onBack}
      footer={props.send || <BigButton onClick={onBack}>Done</BigButton>}
    >
      {!content.round.doneAt && <p className="text-base text-github-text-muted">Still out</p>}
      {asks.map((item, index) => (
        <AskBlock
          key={item.part.thread.id}
          ask={item}
          isSettled={isSettled(item.part.thread.id)}
          onClick={() => go(index)}
        />
      ))}
      {openEarlier.map((item) => (
        <AskBlock
          key={`${item.n}:${item.ask.part.thread.id}`}
          ask={item.ask}
          from={`Round ${item.n}`}
          onClick={() => props.onRound(item.n)}
        />
      ))}
      {also.length > 0 && (
        <h2 className="pt-2 text-lg font-bold text-github-text-primary">Also changed</h2>
      )}
      {also.map((file) => (
        <AlsoFile
          key={file.path}
          path={file.path}
          chunks={file.patch ? focusChunks(file.chunks, file.patch) : file.chunks}
          syntaxTheme={props.syntaxTheme}
        />
      ))}
      {canFinish && commit.state && (
        <>
          {heading && (
            <h2 className="pt-2 text-lg font-bold text-github-text-primary">{heading}</h2>
          )}
          <CommitSteps state={commit.state} isBusy={commit.isBusy} onAct={commit.act} />
        </>
      )}
    </Screen>
  );
}

function AskBlock({
  ask,
  from,
  isSettled = false,
  onClick,
}: {
  ask: Ask;
  /** The round it's in, when that isn't this one. */
  from?: string;
  isSettled?: boolean;
  onClick: () => void;
}) {
  return (
    <Block onClick={onClick}>
      <span className={`flex items-center gap-3 ${isSettled ? 'opacity-50' : ''}`}>
        <span className="min-w-0 flex-1">
          {from && <span className="block text-sm text-github-text-muted">{from}</span>}
          <span className="line-clamp-2">{firstLine(ask.part.sent[0]?.body ?? '')}</span>
        </span>
        {isSettled ? (
          <Check aria-label="Checked" className="shrink-0 text-github-accent" />
        ) : (
          <ChevronRight className="shrink-0" />
        )}
      </span>
    </Block>
  );
}

function AlsoFile({
  path,
  chunks,
  syntaxTheme,
}: {
  path: string;
  chunks: DiffChunk[];
  syntaxTheme?: SyntaxTheme;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="space-y-2">
      <Block onClick={() => setShown(!shown)}>
        <span className="block truncate font-bold">{path.split('/').at(-1)}</span>
        <span className="block truncate text-sm text-github-text-muted">
          {path.split('/').slice(0, -1).join('/')}
        </span>
      </Block>
      {shown &&
        chunks.map((chunk, index) => (
          <CodeLines key={index} lines={chunk.lines} file={path} syntaxTheme={syntaxTheme} />
        ))}
    </div>
  );
}

function AskPage({
  ask,
  content,
  history,
  syntaxTheme,
  followUp,
  diagrams = '',
  isLatest,
}: {
  ask: Ask;
  content: RoundContent;
  history: ThreadHistory | undefined;
  syntaxTheme?: SyntaxTheme;
  followUp: FollowUp | undefined;
  /** The diagrams as the round left them. */
  diagrams?: string;
  isLatest: boolean;
}) {
  const { part } = ask;
  const file = part.thread.file;
  const { chunks } = useAskChunks(ask, content, history);
  const known = viewIdsOf(diagrams);
  // Only what the reply points at: a phone has no room for diagrams nobody mentioned.
  const views = part.replies
    .flatMap((reply) => viewsNamed(reply.body, known))
    .filter((id, index, all) => all.indexOf(id) === index);
  const openLook = useContext(LookContext);
  const hasCode = chunks !== null && chunks.length > 0;
  return (
    <>
      {followUp && (
        <Block className="!bg-github-bg-tertiary">
          {followUp.messages.map((message) => (
            <p key={message.id}>{message.body}</p>
          ))}
        </Block>
      )}
      <Block>
        <CommentBodyRenderer
          body={part.sent.map((m) => m.body).join('\n\n')}
          syntaxTheme={syntaxTheme}
        />
      </Block>
      {part.replies.map((reply) => (
        <div key={reply.id} className="px-1 text-base text-github-text-primary">
          <CommentBodyRenderer body={reply.body} syntaxTheme={syntaxTheme} />
        </div>
      ))}
      {chunks?.map((chunk, index) => (
        <CodeLines key={index} lines={chunk.lines} file={file} syntaxTheme={syntaxTheme} />
      ))}
      {views.length > 0 && (
        <Suspense fallback={null}>
          {views.slice(0, 2).map((id) => (
            <InlineDiagram key={id} source={diagrams} viewId={id} isCurrent={isLatest} />
          ))}
        </Suspense>
      )}
      {!hasCode && part.replies.length === 0 && (
        <p className="text-base text-github-text-muted">Nothing changed here</p>
      )}
      {openLook && file !== GENERAL_THREAD_PATH && history && history.removedIn === undefined && (
        <BigButton
          tone="look"
          onClick={() => openLook({ file, start: history.start, end: history.end })}
        >
          <ScanSearch size={20} /> Look closer
        </BigButton>
      )}
    </>
  );
}

function FollowUpSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (body: string) => void }) {
  const [body, setBody] = useState('');
  return (
    <Sheet label="Follow up" onClose={onClose}>
      <BigText
        autoFocus
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="What should change?"
      />
      <BigButton tone="main" disabled={!body.trim()} onClick={() => onAdd(body.trim())}>
        Add
      </BigButton>
    </Sheet>
  );
}
