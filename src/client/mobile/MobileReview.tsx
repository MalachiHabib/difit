import { ListChecks, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { CommentThread, DiffChunk, DiffLine } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { isWaiting } from '../../utils/looks';
import { commitHeading, CommitSteps } from '../components/rounds/CommitSteps';
import { RoundSteps } from '../components/rounds/RoundSteps';
import { LookContext } from '../contexts/LookContext';
import { useAskMarks } from '../hooks/useAskMarks';
import { useCommit } from '../hooks/useCommit';
import { diagramsAfter, splitRounds, type RoundContent } from '../hooks/useRounds';
import { asksOf, focusChunks, followUpOn, type Ask } from '../utils/askReview';
import { agentNotes } from '../utils/threadTurn';

import { AgentThread } from './AgentThread';
import { AskStep } from './AskStep';
import { CommentSheet, placeOf } from './CommentSheet';
import { FileStep } from './FileStep';
import { MobileLook } from './MobileLook';
import { MobileWholeChange } from './MobileWholeChange';
import type { MobileReviewProps } from './types';
import { BigButton, Block, Screen, Sheet } from './ui';

const nameOf = (path: string) => path.split('/').at(-1) ?? path;
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const firstLine = (body: string) => body.replace(/[`*_>#]/g, '').split('\n')[0] ?? '';

/** One thing to look at. */
type Step = { key: string; title: string; subtitle: string; isDone: boolean } & (
  | { kind: 'ask'; ask: Ask; content: RoundContent }
  | { kind: 'agent'; thread: CommentThread }
  | { kind: 'also'; path: string; chunks: DiffChunk[] }
  | { kind: 'file'; path: string }
);

/** The page, sizing the parts shared with the desktop for a thumb. */
const PHONE =
  'flex h-dvh flex-col bg-github-bg-primary [&_button]:min-h-12 [&_button]:min-w-12 [&_figcaption]:text-sm [&_pre]:whitespace-pre-wrap [&_pre]:break-words [&_pre]:text-[13px] [&_textarea]:text-base';

/** After the last step: send what you wrote, or commit. */
const END = 'end';
/** The scroll of every file. */
const WHOLE = 'whole';

/**
 * The review on a phone: the same stages as the desktop, the whole change and then each round,
 * one at a time. The whole change is one scroll of files. A round goes through its asks and what else
 * it changed. Each ends in what to do next: send, open the next round, or commit.
 */
export function MobileReview(props: MobileReviewProps) {
  const { threads, rounds, histories, viewedFiles, syntaxTheme, look, round, onRound } = props;
  const { markOf, setMark, linkComment, isLinked } = useAskMarks(props.reviewKey);
  const split = splitRounds(threads, rounds);
  const latest = rounds.at(-1);
  const isOut = latest !== undefined && !latest.doneAt;
  const content = split.contents.find((item) => item.round.n === round);
  const isLatest = content !== undefined && !content.next;
  // A later send closes a round too, even if the agent never said it was done.
  const isReady = content !== undefined && (content.round.doneAt !== undefined || !isLatest);

  const followUpOf = (id: string, n: number) =>
    followUpOn(id, n, split, (commentId) => isLinked(commentId, n, id));
  const fileKey = (path: string) => `file:${path}`;

  const asksIn = (from: RoundContent) =>
    asksOf(from, histories).map((ask): Step => {
      const { n } = from.round;
      const { id, file } = ask.part.thread;
      return {
        kind: 'ask',
        key: `${n}:${id}`,
        title: 'You asked',
        subtitle: file === GENERAL_THREAD_PATH ? 'About all of it' : nameOf(file),
        isDone: markOf(n, id) !== undefined || followUpOf(id, n) !== undefined,
        ask,
        content: from,
      };
    });
  const agentKey = (id: string) => `agent:${id}`;
  const fromAgent = (content?.fromAgent ?? []).map(
    (thread): Step => ({
      kind: 'agent',
      key: agentKey(thread.id),
      title: 'From the agent',
      subtitle: thread.file === GENERAL_THREAD_PATH ? 'About all of it' : nameOf(thread.file),
      isDone: markOf(round ?? 0, agentKey(thread.id)) !== undefined,
      thread,
    }),
  );
  const also = (props.alsoChanged ?? []).map(
    ({ path, chunks, patch }): Step => ({
      kind: 'also',
      key: `also:${path}`,
      title: nameOf(path),
      subtitle: 'Also changed',
      isDone: markOf(round ?? 0, fileKey(path)) !== undefined,
      path,
      chunks: patch ? focusChunks(chunks, patch) : chunks,
    }),
  );
  const files = props.wholeChange.files.map(
    ({ path }): Step => ({
      kind: 'file',
      key: fileKey(path),
      title: nameOf(path),
      subtitle: folderOf(path),
      isDone: viewedFiles.has(path),
      path,
    }),
  );
  const steps = round === null ? files : isReady ? [...asksIn(content), ...fromAgent, ...also] : [];
  // The latest round also answers for what earlier rounds left open.
  const earlier = isLatest
    ? split.contents
        .filter((item) => item.round.n < content.round.n)
        .flatMap((item) => asksIn(item).filter((ask) => !ask.isDone))
    : [];
  const done = steps.filter((step) => step.isDone).length;

  const drafts = split.drafts.flatMap(({ thread, sent }) =>
    sent.map((message) => ({ thread, message })),
  );
  // Where you are, and how you got there. Null is the first thing not looked at yet.
  const [at, setAt] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const isWhole = round === null && at !== END;
  const isAtEnd = round === null || (at === END && (drafts.length > 0 || done === steps.length));
  const step = isAtEnd
    ? undefined
    : (steps.find((item) => item.key === at) ?? steps.find((item) => !item.isDone));
  const here = isWhole ? WHOLE : (step?.key ?? END);
  const [isListOpen, setIsListOpen] = useState(false);
  const [comment, setComment] = useState<{
    line?: DiffLine;
    path?: string;
    /** The thread it replies to. */
    threadId?: string;
  } | null>(null);

  const go = (key: string) => {
    setTrail((walked) => [...walked, here]);
    setAt(key);
    setIsListOpen(false);
  };
  const next = () => {
    if (!step) return;
    const index = steps.indexOf(step);
    const after = [...steps.slice(index + 1), ...steps.slice(0, index)].find(
      (item) => !item.isDone,
    );
    if (!step.isDone) {
      if (step.kind === 'ask') setMark(step.content.round.n, step.ask.part.thread.id, 'ok');
      else if (step.kind === 'agent') setMark(round ?? 0, agentKey(step.thread.id), 'ok');
      else if (step.kind === 'also') setMark(round ?? 0, fileKey(step.path), 'ok');
    }
    go(after?.key ?? END);
  };
  const canGoBack = look !== null || trail.length > 0;
  const back = () => {
    if (look) return look.onClose();
    setAt(trail.at(-1) ?? null);
    setTrail(trail.slice(0, -1));
  };
  useBackGesture(canGoBack, back, (look ? 1 : 0) + trail.length > 1);

  // With no rounds there's nothing to open, so a change you had no comments on ends here.
  const canCommit =
    (here === END || isWhole) &&
    !isOut &&
    drafts.length === 0 &&
    earlier.length === 0 &&
    (isLatest || rounds.length === 0);
  // Where the desktop says a round has arrived, or takes you on from an older one.
  const later = rounds.filter((item) => item.n > (round ?? 0) && item.doneAt !== undefined);
  const onward = round === null ? later.at(-1) : later[0];
  const commit = useCommit(canCommit, props.commitVersion);

  const stepPath =
    step?.kind === 'ask'
      ? step.ask.part.thread.file
      : step?.kind === 'agent'
        ? undefined
        : step?.path;
  const addComment = async (body: string) => {
    // Answering settles an ask, but you stay on it until you say Next.
    setAt(here);
    const line = comment?.line;
    const path = comment?.path ?? stepPath;
    if (comment?.threadId) await props.onReply(comment.threadId, body);
    else if (line && path) {
      const { side, number } = placeOf(line);
      if (number === undefined) return;
      const id = await props.onLineComment(path, number, body, line.content, side);
      // Like on the desktop, a comment in an ask's code follows up on the ask.
      if (step?.kind === 'ask') linkComment(id, step.content.round.n, step.ask.part.thread.id);
    } else if (step?.kind === 'ask') await props.onReply(step.ask.part.thread.id, body);
    else await props.onWholeComment(path ? `\`${path}\`: ${body}` : body);
  };
  const heading = commit.state && commitHeading(commit.state);

  const sheet = comment && (
    <LookContext.Consumer>
      {(openLook) => {
        const { line } = comment;
        const path = comment.path ?? stepPath;
        const number = line && line.type !== 'delete' ? line.newLineNumber : undefined;
        return (
          <CommentSheet
            line={line}
            file={path}
            syntaxTheme={syntaxTheme}
            onClose={() => setComment(null)}
            onAdd={addComment}
            onLook={
              openLook && path && number !== undefined
                ? (question) => openLook({ file: path, start: number, end: number }, question)
                : undefined
            }
          />
        );
      }}
    </LookContext.Consumer>
  );

  const progress = steps.length === 0 ? 1 : done / steps.length;
  const counter = (
    <button
      type="button"
      aria-label="All steps"
      onClick={() => setIsListOpen(true)}
      className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-github-bg-tertiary px-4 text-base font-semibold text-github-text-primary active:opacity-80"
    >
      <ListChecks size={18} /> {done}/{steps.length}
    </button>
  );
  const isOpenAsk = step?.kind === 'ask' && !step.isDone;
  const canUndo =
    step?.kind === 'ask' && step.isDone && !followUpOf(step.ask.part.thread.id, round ?? 0);
  const reviewed =
    round === null
      ? 'Whole change'
      : earlier.length > 0
        ? `${earlier.length} still open`
        : `Round ${round} reviewed`;

  return (
    <div className={PHONE}>
      {rounds.length > 0 && (
        <div className="flex shrink-0 px-2 pt-2">
          <RoundSteps rounds={rounds} step={round} onStep={onRound} reviewKey={props.reviewKey} />
        </div>
      )}
      {round === null && (
        // Kept while you send, so it keeps its place.
        <div className={isWhole ? 'contents' : 'hidden'}>
          <Screen
            title={props.title}
            action={counter}
            progress={progress}
            scrollRef={props.scrollRef}
            footer={
              <div className="flex gap-2">
                <BigButton onClick={() => setComment({})}>Comment</BigButton>
                {drafts.length === 0 && onward ? (
                  <BigButton tone="main" onClick={() => onRound(onward.n)}>
                    Open round {onward.n}
                  </BigButton>
                ) : (
                  (drafts.length > 0 || commit.state?.request || commit.state?.repo?.isDirty) && (
                    <BigButton tone="main" onClick={() => go(END)}>
                      {drafts.length > 0 ? `Send ${drafts.length}` : 'Commit'}
                    </BigButton>
                  )
                )}
              </div>
            }
          >
            {agentNotes(threads).map((thread) => (
              <AgentThread
                key={thread.id}
                thread={thread}
                syntaxTheme={syntaxTheme}
                onReply={() => setComment({ threadId: thread.id })}
                onRemoveMessage={props.onRemoveMessage}
              />
            ))}
            <MobileWholeChange
              {...props.wholeChange}
              viewedFiles={viewedFiles}
              onToggleViewed={props.onToggleViewed}
              threads={threads}
              syntaxTheme={syntaxTheme}
              onTap={(path, line) => setComment({ path, line })}
              onRemoveMessage={props.onRemoveMessage}
            />
          </Screen>
        </div>
      )}
      {!isWhole && (
        <Screen
          key={here}
          title={step?.title ?? (drafts.length > 0 ? 'Ready to send' : isOut ? 'Sent' : reviewed)}
          subtitle={step?.subtitle}
          onBack={canGoBack ? back : undefined}
          action={counter}
          progress={progress}
          footer={
            step ? (
              <div className="flex gap-2">
                {canUndo ? (
                  <BigButton onClick={() => setMark(round ?? 0, step.ask.part.thread.id, null)}>
                    Undo
                  </BigButton>
                ) : (
                  <BigButton
                    onClick={() =>
                      setComment(step.kind === 'agent' ? { threadId: step.thread.id } : {})
                    }
                  >
                    {step.kind === 'ask'
                      ? 'Follow up'
                      : step.kind === 'agent'
                        ? 'Reply'
                        : 'Comment'}
                  </BigButton>
                )}
                <BigButton tone="main" onClick={next}>
                  {isOpenAsk ? 'Looks right' : 'Next'}
                </BigButton>
              </div>
            ) : drafts.length > 0 ? (
              <BigButton tone="main" onClick={() => void props.onSend()}>
                <Send size={20} /> Send {count(drafts.length, 'comment')}
              </BigButton>
            ) : onward ? (
              <BigButton tone="main" onClick={() => onRound(onward.n)}>
                Open round {onward.n}
              </BigButton>
            ) : (
              <BigButton onClick={() => setComment({})}>Comment</BigButton>
            )
          }
        >
          {step?.kind === 'ask' && (
            <AskStep
              ask={step.ask}
              content={step.content}
              history={histories[step.ask.part.thread.id]}
              syntaxTheme={syntaxTheme}
              followUp={followUpOf(step.ask.part.thread.id, step.content.round.n)}
              diagrams={diagramsAfter(step.content, props.diagramSource)}
              isLatest={!step.content.next}
              onTap={(line) => setComment({ line })}
              onRemoveMessage={(id) => props.onRemoveMessage(step.ask.part.thread.id, id)}
            />
          )}
          {step?.kind === 'agent' && (
            <AgentThread
              thread={step.thread}
              syntaxTheme={syntaxTheme}
              onRemoveMessage={props.onRemoveMessage}
            />
          )}
          {step?.kind === 'also' && (
            <FileStep
              path={step.path}
              chunks={step.chunks}
              threads={threads}
              syntaxTheme={syntaxTheme}
              onTap={(line) => setComment({ line })}
              onRemoveMessage={props.onRemoveMessage}
            />
          )}
          {!step && (
            <>
              {drafts.map(({ thread, message }) => (
                <Block key={message.id} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-github-text-muted">
                      {thread.file === GENERAL_THREAD_PATH ? 'All of it' : nameOf(thread.file)}
                    </p>
                    <p className="line-clamp-3">{message.body}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove this comment"
                    onClick={() => props.onRemoveMessage(thread.id, message.id)}
                    className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center text-github-text-muted"
                  >
                    <X />
                  </button>
                </Block>
              ))}
              {earlier.map(
                (item) =>
                  item.kind === 'ask' && (
                    <Block key={item.key} onClick={() => onRound(item.content.round.n)}>
                      <span className="block text-sm text-github-text-muted">
                        Still open in round {item.content.round.n}
                      </span>
                      {firstLine(item.ask.part.sent[0]?.body ?? '')}
                    </Block>
                  ),
              )}
              {props.looks.map((item) => (
                <Block
                  key={item.id}
                  onClick={() => props.onOpenLook(item)}
                  className="!bg-[#8957e5]/15"
                >
                  <span className="block truncate font-bold">{item.name ?? nameOf(item.file)}</span>
                  <span className="text-github-text-secondary">
                    {isWaiting(item) ? 'Waiting for an answer' : 'Answered'}
                  </span>
                </Block>
              ))}
              {canCommit && commit.state && (
                <>
                  {heading && (
                    <h2 className="text-lg font-bold text-github-text-primary">{heading}</h2>
                  )}
                  <CommitSteps state={commit.state} isBusy={commit.isBusy} onAct={commit.act} />
                </>
              )}
            </>
          )}
        </Screen>
      )}
      {sheet}
      {look && (
        <div className="fixed inset-0 z-40 flex flex-col">
          <MobileLook key={`${look.spot.file}:${look.spot.start}`} {...look} />
        </div>
      )}
      {isListOpen && (
        <Sheet label="All steps" onClose={() => setIsListOpen(false)}>
          {drafts.length > 0 && (
            <BigButton tone="main" onClick={() => go(END)}>
              <Send size={20} /> {count(drafts.length, 'comment')}
            </BigButton>
          )}
          {steps.map((item) => (
            <Block
              key={item.key}
              onClick={() => {
                if (item.kind !== 'file') return go(item.key);
                setAt(WHOLE);
                setIsListOpen(false);
                props.onOpenFile(item.path);
              }}
              className={item.key === here ? 'ring-2 ring-inset ring-github-accent' : ''}
            >
              <span className={`block ${item.isDone ? 'opacity-50' : ''}`}>
                <span className="block truncate font-bold">
                  {item.isDone && <span aria-label="Looked at">✓ </span>}
                  {item.kind === 'ask'
                    ? firstLine(item.ask.part.sent[0]?.body ?? '')
                    : item.kind === 'agent'
                      ? firstLine(item.thread.messages[0]?.body ?? '')
                      : item.title}
                </span>
                {item.subtitle && (
                  <span className="block truncate text-sm text-github-text-muted">
                    {item.subtitle}
                  </span>
                )}
              </span>
            </Block>
          ))}
        </Sheet>
      )}
    </div>
  );
}

/**
 * Makes the phone's own back gesture go back a step, not out of the review. One history entry
 * stands for "there's a step behind", and is put back while there still is one.
 */
function useBackGesture(canGoBack: boolean, onBack: () => void, hasMore: boolean) {
  const latest = useRef({ onBack, hasMore });
  latest.current = { onBack, hasMore };
  useEffect(() => {
    if (!canGoBack) return;
    const hold = () => window.history.pushState({ reinsStep: true }, '');
    const onPop = () => {
      if (latest.current.hasMore) hold();
      latest.current.onBack();
    };
    hold();
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      const state = window.history.state as { reinsStep?: boolean } | null;
      if (state?.reinsStep) window.history.back();
    };
  }, [canGoBack]);
}
