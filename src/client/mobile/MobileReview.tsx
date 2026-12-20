import { Check, ChevronRight, MessageSquare, ScanSearch, Send, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import { isWaiting } from '../../utils/looks';
import { useAskMarks } from '../hooks/useAskMarks';
import { splitRounds } from '../hooks/useRounds';
import { asksOf, followUpOn } from '../utils/askReview';

import { MobileFile } from './MobileFile';
import { MobileLook } from './MobileLook';
import { MobileRound } from './MobileRound';
import type { MobileReviewProps } from './types';
import { BigButton, BigText, Block, Screen, Sheet } from './ui';

const nameOf = (path: string) => path.split('/').at(-1) ?? path;
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * The review on a phone: one thing on screen at a time, in big blocks. Home says what's next, a
 * file or a round fills the screen, and what you wrote goes out from one button.
 */
export function MobileReview(props: MobileReviewProps) {
  const { files, viewedFiles, threads, rounds, histories, round, onRound, look } = props;
  const [file, setFile] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'send' | 'whole' | null>(null);
  const split = useMemo(() => splitRounds(threads, rounds), [threads, rounds]);
  const marks = useAskMarks(props.reviewKey);
  const { markOf, isLinked } = marks;

  // The phone's own back gesture goes back a screen, not out of the review. One history entry
  // stands for "not home", and is put back while there's still a screen to go back from.
  const isAway = look !== null || round !== null || file !== null;
  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    if (look) look.onClose();
    else if (round !== null) onRound(null);
    else setFile(null);
    return (look !== null && round !== null) || ((look ?? round) !== null && file !== null);
  };
  useEffect(() => {
    if (!isAway) return;
    const hold = () => window.history.pushState({ difitScreen: true }, '');
    const onPop = () => {
      if (backRef.current()) hold();
    };
    hold();
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      const state = window.history.state as { difitScreen?: boolean } | null;
      if (state?.difitScreen) window.history.back();
    };
  }, [isAway]);

  const left = files.filter((f) => !viewedFiles.has(f.path));
  const latest = split.contents.find((content) => content.round.n === rounds.at(-1)?.n);
  const open = latest
    ? asksOf(latest, histories).filter(({ part }) => {
        const id = part.thread.id;
        const n = latest.round.n;
        return (
          markOf(n, id) === undefined &&
          followUpOn(id, n, split, (commentId) => isLinked(commentId, n, id)) === undefined
        );
      }).length
    : 0;

  const drafts = split.drafts.flatMap(({ thread, sent }) =>
    sent.map((message) => ({ thread, message })),
  );
  const sendButton = drafts.length > 0 && (
    <BigButton tone="main" onClick={() => setSheet('send')}>
      <Send size={20} /> Send {count(drafts.length, 'comment')}
    </BigButton>
  );

  const screen = () => {
    if (look) return <MobileLook key={`${look.spot.file}:${look.spot.start}`} {...look} />;
    if (round !== null) {
      return (
        <MobileRound
          key={round}
          {...props}
          n={round}
          marks={marks}
          onBack={() => onRound(null)}
          send={sendButton}
        />
      );
    }
    const index = files.findIndex((f) => f.path === file);
    const current = files[index];
    if (current) {
      const rest = [...files.slice(index + 1), ...files.slice(0, index)];
      const next = rest.find((f) => !viewedFiles.has(f.path));
      return (
        <MobileFile
          key={current.path}
          file={current}
          threads={threads.filter((thread) => thread.file === current.path)}
          position={`${index + 1} of ${files.length}`}
          isViewed={viewedFiles.has(current.path)}
          syntaxTheme={props.syntaxTheme}
          onComment={(line, body, code, side) =>
            props.onLineComment(current.path, line, body, code, side)
          }
          onDone={() => {
            if (!viewedFiles.has(current.path)) props.onToggleViewed(current.path);
            setFile(next?.path ?? null);
          }}
          isLast={!next}
          onBack={() => setFile(null)}
        />
      );
    }
    return (
      <Screen
        title={props.title}
        subtitle={left.length === 0 ? 'All files looked at' : `${count(left.length, 'file')} to go`}
        footer={
          sendButton || (
            <BigButton onClick={() => setSheet('whole')}>
              <MessageSquare size={20} /> Comment on all of it
            </BigButton>
          )
        }
      >
        {latest && (
          <Block
            onClick={() => onRound(latest.round.n)}
            className={latest.round.doneAt && open > 0 ? '!bg-github-accent !text-white' : ''}
          >
            <span className="flex items-center gap-3">
              <span className="flex-1">
                <span className="block text-lg font-bold">
                  Round {latest.round.n} {latest.round.doneAt ? 'is ready' : 'is out'}
                </span>
                <span className="opacity-80">
                  {latest.round.doneAt && open === 0 ? 'All checked' : `${open} to check`}
                </span>
              </span>
              <ChevronRight />
            </span>
          </Block>
        )}
        {props.looks.map((item) => (
          <Block key={item.id} onClick={() => props.onOpenLook(item)} className="!bg-[#8957e5]/15">
            <span className="flex items-center gap-3">
              <ScanSearch className="shrink-0 text-[#8957e5]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{item.name ?? nameOf(item.file)}</span>
                <span className="text-github-text-secondary">
                  {isWaiting(item) ? 'Waiting for an answer' : 'Answered'}
                </span>
              </span>
              <ChevronRight className="shrink-0" />
            </span>
          </Block>
        ))}
        {files.map((item) => {
          const isDone = viewedFiles.has(item.path);
          return (
            <Block key={item.path} onClick={() => setFile(item.path)}>
              <span className={`flex items-center gap-3 ${isDone ? 'opacity-50' : ''}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-bold">{nameOf(item.path)}</span>
                  <span className="block truncate text-sm text-github-text-muted">
                    {folderOf(item.path) || 'top folder'}
                  </span>
                </span>
                {isDone ? (
                  <Check aria-label="Looked at" className="shrink-0 text-github-accent" />
                ) : (
                  <span className="shrink-0 font-mono text-sm">
                    <span className="text-github-accent">+{item.additions}</span>{' '}
                    <span className="text-github-danger">−{item.deletions}</span>
                  </span>
                )}
              </span>
            </Block>
          );
        })}
        <button
          type="button"
          onClick={props.onFullView}
          className="min-h-12 w-full text-sm text-github-text-muted"
        >
          Full view
        </button>
      </Screen>
    );
  };

  return (
    <div className="flex h-dvh flex-col bg-github-bg-primary">
      {screen()}
      {sheet === 'send' && drafts.length > 0 && (
        <Sheet label="Send" onClose={() => setSheet(null)}>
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
          <BigButton
            tone="main"
            onClick={() => {
              setSheet(null);
              setFile(null);
              onRound(null);
              void props.onSend();
            }}
          >
            <Send size={20} /> Send
          </BigButton>
        </Sheet>
      )}
      {sheet === 'whole' && (
        <WholeComment
          onClose={() => setSheet(null)}
          onAdd={(body) => {
            props.onWholeComment(body);
            setSheet(null);
          }}
        />
      )}
    </div>
  );
}

function WholeComment({ onClose, onAdd }: { onClose: () => void; onAdd: (body: string) => void }) {
  const [body, setBody] = useState('');
  return (
    <Sheet label="Comment on all of it" onClose={onClose}>
      <BigText
        autoFocus
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="What should change?"
      />
      <BigButton tone="main" disabled={!body.trim()} onClick={() => onAdd(body.trim())}>
        Add comment
      </BigButton>
    </Sheet>
  );
}
