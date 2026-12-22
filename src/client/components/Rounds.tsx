import {
  FloatingPortal,
  autoUpdate,
  flip,
  hide,
  offset,
  shift,
  size,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { ArrowRight, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { DiffChunk, DiffCommentMessage, DiffFile } from '../../types/diff';
import type { FileChange, RoundContent, ThreadHistory } from '../hooks/useRounds';
import { changeAt, focusChunks, sourcesOf } from '../utils/askReview';
import { isAgentStarted } from '../utils/threadTurn';

import { AskCode } from './AskCode';
import { CommentBodyRenderer } from './CommentBodyRenderer';
import type { AppearanceSettings } from './SettingsModal';

const MAX_MARKED_LINES = 3000;

type Props = {
  files: FileChange[];
  /** The latest round, whose changes these are. */
  n: number;
  contents: RoundContent[];
  histories: Record<string, ThreadHistory>;
  /** Where the round's own diff comes from. */
  roundDiffUrl: string;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  /** Opens an ask, or another item, in a round. */
  onOpen: (n: number, item: string) => void;
};

type Spot = { path: string; line: number; anchor: HTMLElement };

/** The marked line whose gutter was clicked, if one was. */
function markedSpot(target: EventTarget | null, files: FileChange[]): Spot | null {
  const anchor =
    target instanceof Element
      ? target.closest<HTMLElement>('tr[data-new-line] > td:first-child')
      : null;
  const path = anchor?.closest<HTMLElement>('[data-file-path]')?.dataset.filePath;
  if (!anchor || path === undefined) return null;
  const line = Number(anchor.parentElement?.dataset.newLine);
  const isMarked = files
    .find((file) => file.path === path)
    ?.ranges.some((range) => line >= range.start && line <= range.end);
  return isMarked ? { path, line, anchor } : null;
}

/**
 * Marks the diff lines that changed after the latest send, with a bar in the gutter. The bar opens
 * what changed there and why.
 */
export function ChangedLines(props: Props) {
  const { files } = props;
  const [spot, setSpot] = useState<Spot | null>(null);

  // The code moved on, so the line may be another one now.
  const [spotFiles, setSpotFiles] = useState(files);
  if (spotFiles !== files) {
    setSpotFiles(files);
    setSpot(null);
  }

  // Caught before the diff sees it, where a click on a line moves the cursor.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.shiftKey) return;
      const clicked = markedSpot(event.target, files);
      if (!clicked) return;
      event.stopPropagation();
      setSpot((open) => (open?.anchor === clicked.anchor ? null : clicked));
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [files]);

  const css = useMemo(() => markCss(files), [files]);
  if (css === null) return null;
  return (
    <>
      <style>{css}</style>
      {spot && (
        <ChangePeek
          key={`${spot.path}:${spot.line}`}
          {...props}
          spot={spot}
          onClose={() => setSpot(null)}
        />
      )}
    </>
  );
}

function markCss(files: FileChange[]): string | null {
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
  const gutters = selectors.map((selector) => `${selector}:first-child`);
  const hovered = gutters.map((selector) => `${selector}:hover`);
  return `${gutters.join(',\n')} { box-shadow: inset 2px 0 #a371f7; background-image: linear-gradient(rgb(163 113 247 / 0.1), rgb(163 113 247 / 0.1)); cursor: pointer; }
${hovered.join(',\n')} { box-shadow: inset 4px 0 #a371f7; background-image: linear-gradient(rgb(163 113 247 / 0.22), rgb(163 113 247 / 0.22)); }`;
}

/** The round's chunks for one file. Null while they load. */
function useRoundChunks(roundDiffUrl: string, path: string) {
  const [chunks, setChunks] = useState<DiffChunk[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetch(roundDiffUrl)
      .then((r) => (r.ok ? (r.json() as Promise<{ files?: DiffFile[] }>) : { files: [] }))
      .catch(() => ({ files: [] }))
      .then(({ files }: { files?: DiffFile[] }) => {
        if (!cancelled) setChunks(files?.find((file) => file.path === path)?.chunks ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [roundDiffUrl, path]);
  return chunks;
}

/** One change of the latest round, beside its line: what was said about it, and before and after. */
function ChangePeek({
  spot,
  n,
  contents,
  histories,
  roundDiffUrl,
  syntaxTheme,
  onOpen,
  onClose,
}: Props & { spot: Spot; onClose: () => void }) {
  const chunks = useRoundChunks(roundDiffUrl, spot.path);
  const change = chunks ? changeAt(chunks, spot.line) : undefined;
  const sources = change ? sourcesOf(change, spot.path, n, contents, histories) : [];
  const only = sources[0];

  const panel = useRef<HTMLDivElement>(null);
  const { refs, floatingStyles, context, middlewareData } = useFloating({
    open: true,
    onOpenChange: (open) => {
      if (!open) onClose();
    },
    elements: { reference: spot.anchor },
    placement: 'bottom-start',
    strategy: 'fixed',
    middleware: [
      offset(4),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply: ({ availableHeight, elements }) => {
          elements.floating.style.setProperty('--room', `${Math.max(160, availableHeight)}px`);
        },
      }),
      hide(),
    ],
    whileElementsMounted: autoUpdate,
  });
  // Not a focus manager: it would put an element of its own in the table row.
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  const { getFloatingProps } = useInteractions([useDismiss(context)]);

  const openButton = (round: number, item: string) => (
    <button
      type="button"
      onClick={() => onOpen(round, item)}
      className="ml-auto flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#a371f7] hover:bg-[#a371f7]/15"
    >
      Open in Round {round} <ArrowRight size={13} />
    </button>
  );

  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        {...getFloatingProps()}
        aria-label={`Changed in Round ${n}`}
        role="dialog"
        style={{
          ...floatingStyles,
          visibility: middlewareData.hide?.referenceHidden ? 'hidden' : undefined,
        }}
        className="z-40 w-[min(900px,calc(100vw-16px))]"
      >
        <div
          ref={panel}
          tabIndex={-1}
          className="flex max-h-[min(var(--room),520px)] flex-col overflow-hidden rounded-lg border border-github-border bg-github-bg-primary shadow-xl outline-none"
        >
          <header className="flex shrink-0 items-center gap-2 border-b border-github-border bg-github-bg-secondary py-1 pl-3 pr-1.5">
            <span className="text-xs font-semibold text-github-text-primary">
              Changed in Round {n}
            </span>
            {change && sources.length < 2 && openButton(only?.round ?? n, only?.item ?? 'also')}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={`rounded p-1.5 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary ${
                change && sources.length < 2 ? '' : 'ml-auto'
              }`}
            >
              <X size={14} />
            </button>
          </header>
          <div className="min-h-0 space-y-3 overflow-y-auto p-3">
            {!chunks && <p className="text-sm text-github-text-muted">Loading…</p>}
            {chunks && !change && (
              <p className="text-sm text-github-text-muted">
                difit couldn't read what changed here.
              </p>
            )}
            {chunks && change && (
              <AskCode
                chunks={focusChunks(chunks, change)}
                file={spot.path}
                syntaxTheme={syntaxTheme}
              />
            )}
            {sources.map(({ part, round, item }) => (
              <div key={part.thread.id} className="flex items-start gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  {item === 'agent' ? (
                    <Words who="Agent" messages={part.thread.messages.slice(0, 1)} />
                  ) : (
                    <>
                      {!part.sent.some(({ id }) => id === part.thread.messages[0]?.id) && (
                        <Words
                          who={isAgentStarted(part.thread) ? 'Agent, earlier' : 'You, earlier'}
                          messages={part.thread.messages.slice(0, 1)}
                        />
                      )}
                      <Words who="You" messages={part.sent} />
                      <Words who="Agent" messages={part.replies} />
                    </>
                  )}
                </div>
                {sources.length > 1 && openButton(round, item)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </FloatingPortal>
  );
}

function Words({ who, messages }: { who: string; messages: DiffCommentMessage[] }) {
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
