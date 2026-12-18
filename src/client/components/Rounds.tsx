import { ChevronDown, ChevronRight, GitCompare } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { CommentThread } from '../../types/diff';
import { firstLine } from '../../utils/threadState';
import {
  changesNear,
  formatRanges,
  reviewerMessages,
  type FileChange,
  type Round,
  type RoundChanges,
} from '../hooks/useRounds';
import { threadLocation } from '../utils/threadTurn';

const MAX_MARKED_LINES = 3000;

/** Tints the diff lines that changed after the latest send, so the eye goes to what's new. */
export function ChangedLines({ files }: { files: FileChange[] }) {
  const selectors: string[] = [];
  for (const file of files) {
    const scope = `[data-file-path="${CSS.escape(file.path)}"]`;
    for (const range of file.ranges) {
      for (let line = range.start; line <= range.end; line += 1) {
        if (selectors.length >= MAX_MARKED_LINES) break;
        selectors.push(`${scope} tr[data-new-line="${line}"] > td`);
      }
    }
  }
  if (selectors.length === 0) return null;
  const all = selectors.join(',\n');
  const gutters = selectors.map((selector) => `${selector}:first-child`).join(',\n');
  return (
    <style>{`${all} { background-image: linear-gradient(rgb(163 113 247 / 0.16), rgb(163 113 247 / 0.16)); }
${gutters} { box-shadow: inset 3px 0 #a371f7; }`}</style>
  );
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Lists changed files with their line counts; clicking one jumps to it. */
function ChangedFiles({
  files,
  onSelectFile,
}: {
  files: FileChange[];
  onSelectFile: (path: string) => void;
}) {
  if (files.length === 0) {
    return <p className="px-4 py-2 text-xs text-github-text-muted">No code changed.</p>;
  }
  return (
    <ul>
      {files.map((file) => (
        <li key={file.path}>
          <button
            type="button"
            onClick={() => onSelectFile(file.path)}
            className="flex w-full items-center gap-2 px-4 py-1.5 text-left text-xs hover:bg-github-bg-tertiary"
          >
            <span className="min-w-0 flex-1 truncate font-mono text-github-text-primary">
              {file.path}
            </span>
            <span className="shrink-0 font-mono text-green-600">+{file.added}</span>
            <span className="shrink-0 font-mono text-red-500">−{file.removed}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Lists the reviewer's comments in one send, as rows that jump to the thread. */
function RoundComments({
  items,
  onSelect,
}: {
  items: { thread: CommentThread; body: string }[];
  onSelect: (thread: CommentThread) => void;
}) {
  return (
    <ul>
      {items.map(({ thread, body }, index) => (
        <li key={`${thread.id}-${index}`}>
          <button
            type="button"
            onClick={() => onSelect(thread)}
            className="block w-full px-4 py-1.5 text-left hover:bg-github-bg-tertiary"
          >
            <span className="block truncate font-mono text-[11px] text-github-text-secondary">
              {threadLocation(thread)}
            </span>
            <span className="block truncate text-sm text-github-text-primary">
              {firstLine(body)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Shows the review as rounds: what you've written and not sent, then each send with the comments
 * in it and what changed in the code after it. The latest round's changes are live.
 */
export function RoundsTimeline({
  threads,
  rounds,
  latestChanges,
  changesBetween,
  markChanges,
  onMarkChanges,
  onSelect,
  onSelectFile,
}: {
  threads: CommentThread[];
  rounds: Round[];
  latestChanges: RoundChanges | null;
  changesBetween: (from: number, to?: number) => Promise<RoundChanges | null>;
  markChanges: boolean;
  onMarkChanges: (mark: boolean) => void;
  onSelect: (thread: CommentThread) => void;
  onSelectFile: (path: string) => void;
}) {
  const bySend = new Map<number | 'draft', { thread: CommentThread; body: string }[]>();
  for (const thread of threads) {
    for (const { message, round } of reviewerMessages(thread, rounds)) {
      const key = round?.n ?? 'draft';
      bySend.set(key, [...(bySend.get(key) ?? []), { thread, body: message.body }]);
    }
  }
  const drafts = bySend.get('draft') ?? [];
  const latest = rounds.at(-1);
  const earlier = rounds.slice(0, -1).reverse();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto text-github-text-primary">
      {drafts.length > 0 && (
        <section aria-label="Not sent yet" className="border-b border-github-border pb-1">
          <h3 className="px-4 pb-1 pt-3 text-xs font-semibold text-github-text-secondary">
            Not sent yet · {plural(drafts.length, 'comment')}
          </h3>
          <RoundComments items={drafts} onSelect={onSelect} />
        </section>
      )}

      {!latest && (
        <p className="px-4 py-6 text-center text-xs text-github-text-muted">
          Nothing sent yet. After each send, what the agent changes shows here.
        </p>
      )}

      {latest && (
        <section
          aria-label={`Since send ${latest.n}`}
          className="border-b border-github-border pb-2"
        >
          <div className="flex items-center gap-2 px-4 pb-1 pt-3">
            <GitCompare size={14} className="text-[#a371f7]" />
            <h3 className="flex-1 text-xs font-semibold">
              Since send {latest.n} · {timeOf(latest.sentAt)}
            </h3>
            <label className="flex items-center gap-1 text-[11px] text-github-text-secondary">
              <input
                type="checkbox"
                checked={markChanges}
                onChange={(event) => onMarkChanges(event.target.checked)}
                className="accent-[#a371f7]"
              />
              Mark in diff
            </label>
          </div>
          {latestChanges ? (
            <>
              <p className="px-4 pb-1 text-[11px] text-github-text-secondary">
                {plural(latestChanges.files.length, 'file')} changed
              </p>
              <ChangedFiles files={latestChanges.files} onSelectFile={onSelectFile} />
            </>
          ) : (
            <p className="px-4 py-2 text-xs text-github-text-muted">Reading changes...</p>
          )}
          {(bySend.get(latest.n) ?? []).length > 0 && (
            <>
              <h4 className="px-4 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wide text-github-text-muted">
                You sent
              </h4>
              <RoundComments items={bySend.get(latest.n) ?? []} onSelect={onSelect} />
            </>
          )}
        </section>
      )}

      {earlier.map((round) => (
        <EarlierRound
          key={round.n}
          round={round}
          next={rounds.find((other) => other.n > round.n)}
          items={bySend.get(round.n) ?? []}
          changesBetween={changesBetween}
          onSelect={onSelect}
          onSelectFile={onSelectFile}
        />
      ))}
    </div>
  );
}

/** Shows an earlier send folded, with its comments and, opened, what changed before the next send. */
function EarlierRound({
  round,
  next,
  items,
  changesBetween,
  onSelect,
  onSelectFile,
}: {
  round: Round;
  next?: Round;
  items: { thread: CommentThread; body: string }[];
  changesBetween: (from: number, to?: number) => Promise<RoundChanges | null>;
  onSelect: (thread: CommentThread) => void;
  onSelectFile: (path: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [changes, setChanges] = useState<RoundChanges | null>(null);

  useEffect(() => {
    if (!isOpen || changes) return;
    void changesBetween(round.n, next?.n).then(setChanges);
  }, [isOpen, changes, changesBetween, round.n, next?.n]);

  return (
    <section aria-label={`Send ${round.n}`} className="border-b border-github-border">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        className="flex w-full items-center gap-2 px-4 py-2 text-left text-xs text-github-text-secondary hover:bg-github-bg-tertiary"
      >
        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span className="flex-1 font-semibold">
          Send {round.n} · {timeOf(round.sentAt)}
        </span>
        <span>{plural(items.length, 'comment')}</span>
      </button>
      {isOpen && (
        <div className="pb-2">
          <RoundComments items={items} onSelect={onSelect} />
          <h4 className="px-4 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wide text-github-text-muted">
            Changed before send {next?.n ?? 'now'}
          </h4>
          {changes ? (
            <ChangedFiles files={changes.files} onSelectFile={onSelectFile} />
          ) : (
            <p className="px-4 py-1 text-xs text-github-text-muted">Reading changes...</p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Shows under a thread what changed near it after your latest message in it went out, so you can
 * see the agent acted without taking its word for it.
 */
export function RoundFooter({
  thread,
  rounds,
  latestChanges,
}: {
  thread: CommentThread;
  rounds: Round[];
  latestChanges: RoundChanges | null;
}) {
  const mine = reviewerMessages(thread, rounds).at(-1);
  if (!mine) return null;
  if (!mine.round) {
    return (
      <p className="ml-4 pl-3 text-[11px] text-github-text-muted">Goes with your next send.</p>
    );
  }
  const latest = rounds.at(-1);
  if (mine.round.n !== latest?.n) {
    return (
      <p className="ml-4 pl-3 text-[11px] text-github-text-muted">Sent in send {mine.round.n}.</p>
    );
  }
  if (!latestChanges) return null;
  const near = changesNear(thread, latestChanges.files);
  return (
    <p className="ml-4 flex items-center gap-1.5 pl-3 text-[11px] text-github-text-secondary">
      <GitCompare size={11} className={near.length > 0 ? 'text-[#a371f7]' : ''} />
      {near.length > 0
        ? `Changed here since send ${mine.round.n}: ${formatRanges(near)}`
        : `Nothing changed near here since send ${mine.round.n}.`}
    </p>
  );
}
