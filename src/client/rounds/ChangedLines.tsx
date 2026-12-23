import type { RoundContent, ThreadHistory } from './rounds';
import type { Message } from '../../review/model';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { DiffChunk, FileChange } from '../../types/diff';
import { changeAt, focusChunks, sourcesOf, type Addressed, type ChangeSource } from './askReview';
import { isAgentStarted } from '../comments/threadTurn';

import { useReviewAddress } from '../page/ReviewAddressContext';
import { AskCode } from './AskCode';
import { roundDiffQuery } from './useRounds';
import { CommentBodyRenderer } from '../comments/CommentBodyRenderer';
import { FloatingWindow } from '../shared/FloatingWindow';
import type { AppearanceSettings } from '../settings/appearanceSettings';

const MAX_MARKED_LINES = 3000;

type Marks = Pick<FileChange, 'path' | 'ranges'>[];

type Props = {
  files: FileChange[];
  addressed: Addressed[];
  n: number;
  contents: RoundContent[];
  histories: Record<string, ThreadHistory>;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  onOpen: (n: number, item: string) => void;
};

type Spot = { path: string; line: number; anchor: HTMLElement };

const isMarked = (marks: Marks, path: string, line: number) =>
  marks.some(
    (file) =>
      file.path === path && file.ranges.some(({ start, end }) => line >= start && line <= end),
  );

function markedSpot(target: EventTarget | null, marks: Marks): Spot | null {
  const anchor =
    target instanceof Element
      ? target.closest<HTMLElement>('tr[data-new-line] > td:first-child')
      : null;
  const path = anchor?.closest<HTMLElement>('[data-file-path]')?.dataset.filePath;
  if (!anchor || path === undefined) return null;
  const line = Number(anchor.parentElement?.dataset.newLine);
  return isMarked(marks, path, line) ? { path, line, anchor } : null;
}

export function ChangedLines(props: Props) {
  const { files, addressed } = props;
  const [open, setOpen] = useState<{ spot: Spot; window: number } | null>(null);
  const isPlaced = useRef(false);

  const marks = useMemo<Marks>(
    () => [
      ...files,
      ...addressed.map(({ part, start, end }) => ({
        path: part.thread.file,
        ranges: [{ start, end }],
      })),
    ],
    [files, addressed],
  );
  const css = useMemo(() => markCss(marks), [marks]);

  const [openCss, setOpenCss] = useState(css);
  if (openCss !== css) {
    setOpenCss(css);
    setOpen(null);
  }

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.shiftKey) return;
      const spot = markedSpot(event.target, marks);
      if (!spot) return;
      event.stopPropagation();
      setOpen((was) => {
        if (was?.spot.anchor === spot.anchor) return null;
        if (was && isPlaced.current) return { spot, window: was.window };
        isPlaced.current = false;
        return { spot, window: (was?.window ?? 0) + 1 };
      });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [marks]);

  const isOpen = open !== null;
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (event.target instanceof Element && event.target.closest('input, textarea')) return;
      setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  if (css === null) return null;
  return (
    <>
      <style>{css}</style>
      {open && (
        <ChangeWindow
          key={open.window}
          {...props}
          spot={open.spot}
          onPlaced={() => {
            isPlaced.current = true;
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function markCss(marks: Marks): string | null {
  const selectors: string[] = [];
  for (const file of marks) {
    const scope = `[data-file-path="${CSS.escape(file.path)}"]`;
    for (const range of file.ranges) {
      for (let line = range.start; line <= range.end; line += 1) {
        if (selectors.length >= MAX_MARKED_LINES) break;
        selectors.push(`${scope} tr[data-new-line="${line}"] > td`);
      }
    }
  }
  if (selectors.length === 0) return null;
  const gutters = selectors.map((selector) => `${selector}:first-child`);
  const hovered = gutters.map((selector) => `${selector}:hover`);
  return `${gutters.join(',\n')} { box-shadow: inset 2px 0 #a371f7; background-image: linear-gradient(rgb(163 113 247 / 0.1), rgb(163 113 247 / 0.1)); cursor: pointer; }
${hovered.join(',\n')} { box-shadow: inset 4px 0 #a371f7; background-image: linear-gradient(rgb(163 113 247 / 0.22), rgb(163 113 247 / 0.22)); }`;
}

function useRoundChunks(n: number, path: string): DiffChunk[] | null {
  const { data, isPending } = useQuery(roundDiffQuery(useReviewAddress(), n));
  if (isPending) return null;
  return data?.files?.find((file) => file.path === path)?.chunks ?? [];
}

const GAP = 8;

function placeBy(anchor: HTMLElement) {
  const box = anchor.getBoundingClientRect();
  const w = Math.min(900, window.innerWidth - 2 * GAP);
  const x = Math.max(GAP, Math.min(box.left, window.innerWidth - GAP - w));
  const below = window.innerHeight - box.bottom - 2 * GAP;
  const above = box.top - 2 * GAP;
  const isUp = below < 320 && above > below;
  const h = Math.max(160, Math.min(520, isUp ? above : below));
  const y = isUp ? box.top - GAP / 2 - h : box.bottom + GAP / 2;
  return { initial: { x, y, w, h }, fit: isUp ? ('up' as const) : ('down' as const) };
}

type Change = { round: number; chunks: DiffChunk[]; sources: ChangeSource[] };

function ChangeWindow({
  spot,
  files,
  addressed,
  n,
  contents,
  histories,
  syntaxTheme,
  onOpen,
  onPlaced,
  onClose,
}: Props & { spot: Spot; onPlaced: () => void; onClose: () => void }) {
  const [place] = useState(() => placeBy(spot.anchor));
  const isLatest = isMarked(files, spot.path, spot.line);
  const chunks = useRoundChunks(n, spot.path);
  const isLoading = isLatest && chunks === null;

  const changes: Change[] = [];
  const header = isLatest && chunks ? changeAt(chunks, spot.line) : undefined;
  if (chunks && header) {
    const sources = sourcesOf(header, spot.path, n, contents, histories);
    changes.push({ round: n, chunks: focusChunks(chunks, header), sources });
  }
  for (const done of isLoading ? [] : addressed) {
    const { part, start, end, segment } = done;
    if (part.thread.file !== spot.path || spot.line < start || spot.line > end) continue;
    if (changes.some((c) => c.sources.some((s) => s.item === done.item))) continue;
    changes.push({
      round: done.round,
      chunks: focusChunks(segment.chunks ?? [], segment.patch),
      sources: [done],
    });
  }

  const rounds = [...new Set(changes.map((change) => change.round))].sort((a, b) => a - b);
  const title =
    rounds.length > 1
      ? `Changed in Rounds ${rounds.join(' and ')}`
      : `Changed in Round ${rounds[0] ?? n}`;
  const openButton = (round: number, item: string) => (
    <button
      type="button"
      onClick={() => onOpen(round, item)}
      className="ml-auto flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#a371f7] hover:bg-[#a371f7]/15"
    >
      Open in Round {round} <ArrowRight size={13} />
    </button>
  );
  const linkOf = (change: Change, source: ChangeSource | undefined) =>
    openButton(source?.round ?? change.round, source?.item ?? 'also');
  const [first] = changes;
  const isSingle = changes.length === 1 && first !== undefined && first.sources.length < 2;

  return (
    <FloatingWindow
      label={title}
      title={<span className="font-semibold text-github-text-primary">{title}</span>}
      actions={isSingle ? linkOf(first, first.sources[0]) : undefined}
      initial={place.initial}
      fit={place.fit}
      onPlaced={onPlaced}
      onClose={onClose}
    >
      <div
        key={`${spot.path}:${spot.line}`}
        className="h-full min-h-0 space-y-3 overflow-y-auto p-3"
      >
        {isLoading && <p className="text-sm text-github-text-muted">Loading…</p>}
        {!isLoading && changes.length === 0 && (
          <p className="text-sm text-github-text-muted">reins couldn't read what changed here.</p>
        )}
        {changes.map((change, index) => (
          <section
            key={index}
            className={`space-y-3 ${index > 0 ? 'border-t border-github-border pt-3' : ''}`}
          >
            {!isSingle && change.sources.length === 0 && (
              <div className="flex">{linkOf(change, undefined)}</div>
            )}
            <AskCode chunks={change.chunks} file={spot.path} syntaxTheme={syntaxTheme} />
            {change.sources.map((source) => (
              <Conversation
                key={source.part.thread.id}
                source={source}
                link={isSingle ? null : linkOf(change, source)}
              />
            ))}
          </section>
        ))}
      </div>
    </FloatingWindow>
  );
}

function Conversation({ source, link }: { source: ChangeSource; link: ReactNode }) {
  const { thread, sent, replies } = source.part;
  const root = thread.messages.slice(0, 1);
  const startedEarlier = !sent.some(({ id }) => id === root[0]?.id);
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-2">
        {source.item === 'agent' ? (
          <Words who="Agent" messages={root} />
        ) : (
          <>
            {startedEarlier && (
              <Words
                who={isAgentStarted(thread) ? 'Agent, earlier' : 'You, earlier'}
                messages={root}
              />
            )}
            <Words who="You" messages={sent} />
            <Words who="Agent" messages={replies} />
          </>
        )}
      </div>
      {link}
    </div>
  );
}

function Words({ who, messages }: { who: string; messages: Message[] }) {
  if (messages.length === 0) return null;
  const isAgent = who.startsWith('Agent');
  return (
    <div
      className={`border-l-2 pl-3 ${isAgent ? 'border-[#a371f7]' : 'border-github-text-muted/40'}`}
    >
      <div
        className={`text-[10px] font-semibold uppercase tracking-wide ${isAgent ? 'text-[#a371f7]' : 'text-github-text-muted'}`}
      >
        {who}
      </div>
      <div className="text-sm text-github-text-primary">
        {messages.map((message) => (
          <CommentBodyRenderer key={message.id} body={message.body} />
        ))}
      </div>
    </div>
  );
}
