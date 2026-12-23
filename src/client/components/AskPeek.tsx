import { MessageSquarePlus, X } from 'lucide-react';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { DiffChunk, DiffFile, DiffLine } from '../../types/diff';
import { LookContext } from '../contexts/LookContext';
import { lineNow, wholeFileRows } from '../utils/askReview';

import { CommentBodyRenderer } from './CommentBodyRenderer';
import { CommentForm } from './CommentForm';
import { EnhancedPrismSyntaxHighlighter } from './EnhancedPrismSyntaxHighlighter';
import type { AppearanceSettings } from './SettingsModal';
import { useReviewUrl } from '../contexts/ReviewUrlContext';

const CODE =
  'min-w-0 flex-1 whitespace-pre-wrap break-all pr-3 [&_code]:!bg-transparent [&_pre]:m-0 [&_pre]:!bg-transparent [&_pre]:p-0';

/** A comment waiting for the next send, on one line of the file as it is now. */
type PeekDraft = { id: string; line: number; body: string };

type Props = {
  file: string;
  /** The words pinned above the code: the ask, or what the code is. */
  title: ReactNode;
  /** The saved copy of the code to show: a snapshot, or 'working' for now. */
  at: string;
  /** Where the round's own diff comes from, to mark what it changed. */
  roundDiffUrl: string;
  /** The ask's lines: new-side lines, or old-side lines when `gone`. */
  mark?: { start: number; end: number };
  gone?: boolean;
  drafts: PeekDraft[];
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  /** Adds a comment on a line of the code as it is now. */
  onComment: (line: number, body: string, code: string) => void;
  onClose: () => void;
};

type RoundFile = {
  text: string;
  chunks: DiffChunk[];
  /** Where each line is in the code as it is now, or undefined when it's gone since. */
  now: (line: number) => number | undefined;
};

const blobPath = (file: string, ref: string) =>
  `/api/blob/${encodeURIComponent(file)}?ref=${encodeURIComponent(ref)}`;

const readText = async (url: string): Promise<string | null> => {
  const response = await fetch(url);
  return response.ok ? response.text() : null;
};

/** The file as it was at `at`, with the round's chunks for it. Null while it loads. */
function useRoundFile(file: string, at: string, roundDiffUrl: string) {
  const [data, setData] = useState<RoundFile | null>(null);
  const [failed, setFailed] = useState(false);
  const reviewUrl = useReviewUrl();
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [then, latest, diff] = await Promise.all([
        readText(reviewUrl(blobPath(file, at))),
        at === 'working' ? null : readText(reviewUrl(blobPath(file, 'working'))),
        fetch(roundDiffUrl).then((r) =>
          r.ok ? (r.json() as Promise<{ files?: DiffFile[] }>) : { files: [] },
        ),
      ]);
      const own = diff.files?.find((f) => f.path === file);
      // A file the round deleted has no text left, only its removed lines.
      if (then === null && !own) throw new Error('no such file');
      const text = then ?? '';
      const now = at === 'working' ? (line: number) => line : lineNow(text, latest ?? '');
      if (!cancelled) setData({ text, chunks: own?.chunks ?? [], now });
    };
    load().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [file, at, roundDiffUrl, reviewUrl]);
  return { data, failed };
}

/**
 * The whole file around an ask, over the pane: the round's changes marked in place, the ask's
 * lines marked in the gutter, and the ask's words pinned on top. Closing it leaves the pane as it
 * was. Any line takes a comment, which goes with the next send.
 */
export function AskPeek(props: Props) {
  const { file, mark, gone, onComment, drafts } = props;
  const { data, failed } = useRoundFile(file, props.at, props.roundDiffUrl);
  const rows = data ? wholeFileRows(data.text, data.chunks) : [];
  const [composing, setComposing] = useState<number | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const openLook = useContext(LookContext);

  const isMarked = (line: DiffLine) => {
    if (!mark) return false;
    const n = gone
      ? line.type === 'delete'
        ? line.oldLineNumber
        : undefined
      : line.type !== 'delete'
        ? line.newLineNumber
        : undefined;
    return n !== undefined && n >= mark.start && n <= mark.end;
  };

  // Opens on the ask, in the middle of the view.
  const loaded = data !== null;
  useLayoutEffect(() => {
    if (!loaded) return;
    const first =
      body.current?.querySelector('[data-mark="true"]') ??
      body.current?.querySelector('[data-change="true"]');
    if (first instanceof HTMLElement && body.current) {
      body.current.scrollTop = first.offsetTop - body.current.clientHeight / 3;
    }
  }, [loaded]);

  return (
    <div
      role="dialog"
      aria-label={file}
      className="absolute inset-0 z-20 flex flex-col bg-github-bg-primary"
    >
      <header className="shrink-0 border-b border-github-border bg-github-bg-secondary py-3 shadow-sm">
        <div className="mx-auto flex max-w-[1180px] items-start gap-4 px-8">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-github-text-muted">
              <span className="font-mono text-github-text-secondary">{file}</span>
            </div>
            <div className="mt-1 line-clamp-3 text-[15px] text-github-text-primary">
              {props.title}
            </div>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-github-border bg-github-bg-primary px-2.5 py-1 text-xs text-github-text-secondary hover:text-github-text-primary"
          >
            <X size={13} /> Close
            <kbd className="font-mono text-[10px] text-github-text-muted">Space</kbd>
          </button>
        </div>
      </header>
      <div ref={body} className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1180px] px-8 py-4">
          {failed && (
            <p className="text-sm text-github-text-muted">
              reins couldn't read this file at that point.
            </p>
          )}
          {!data && !failed && <p className="text-sm text-github-text-muted">Loading…</p>}
          {data && (
            <div className="overflow-hidden rounded-lg border border-github-border font-mono text-[12.5px] leading-[22px]">
              {rows.map((row, index) => {
                const n = row.type === 'delete' ? undefined : row.newLineNumber;
                // A comment always goes on the latest code, wherever this line is in it now.
                const target = n === undefined ? undefined : data.now(n);
                const marked = isMarked(row);
                const here = target === undefined ? [] : drafts.filter((d) => d.line === target);
                return (
                  <div key={index}>
                    <div
                      data-mark={marked ? 'true' : undefined}
                      data-change={row.type !== 'normal' ? 'true' : undefined}
                      className={`group flex ${
                        row.type === 'add'
                          ? 'bg-diff-addition-bg'
                          : row.type === 'delete'
                            ? 'bg-diff-deletion-bg'
                            : ''
                      }`}
                    >
                      <span className="relative w-6 shrink-0 select-none">
                        {target !== undefined && (
                          <button
                            type="button"
                            aria-label={`Comment on line ${n}`}
                            onClick={() => setComposing(n ?? null)}
                            className="absolute left-1 top-[3px] hidden h-4 w-4 items-center justify-center rounded bg-github-accent text-white group-hover:flex"
                          >
                            <MessageSquarePlus size={11} />
                          </button>
                        )}
                      </span>
                      <span
                        className={`w-11 shrink-0 select-none pr-2 text-right ${
                          marked
                            ? 'text-[#a371f7] shadow-[inset_3px_0_#a371f7]'
                            : 'text-github-text-muted'
                        }`}
                      >
                        {row.type === 'delete' ? row.oldLineNumber : row.newLineNumber}
                      </span>
                      <span
                        className={`w-4 shrink-0 select-none ${
                          row.type === 'add' ? 'text-diff-addition-text' : 'text-github-danger'
                        }`}
                      >
                        {row.type === 'add' ? '+' : row.type === 'delete' ? '−' : ' '}
                      </span>
                      <EnhancedPrismSyntaxHighlighter
                        code={row.content || ' '}
                        filename={file}
                        syntaxTheme={props.syntaxTheme}
                        className={`${CODE} ${row.type === 'delete' ? 'line-through decoration-github-danger/60' : ''}`}
                      />
                    </div>
                    {here.map((draft) => (
                      <div
                        key={draft.id}
                        className="border-y border-github-warning/30 bg-github-warning/5 py-2 pl-[5.25rem] pr-4 font-sans text-sm"
                      >
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-github-warning">
                          Your comment
                        </span>
                        <div className="text-github-text-primary">
                          <CommentBodyRenderer body={draft.body} />
                        </div>
                      </div>
                    ))}
                    {composing === n && target !== undefined && (
                      <div className="border-y border-github-border bg-github-bg-secondary py-2 pl-[5.25rem] pr-4 font-sans">
                        <CommentForm
                          embedded
                          title={`Line ${n}`}
                          submitLabel="Add comment"
                          placeholder="What should change here?"
                          onSubmit={(text) => {
                            onComment(target, text, row.content);
                            setComposing(null);
                            return Promise.resolve();
                          }}
                          onCancel={() => setComposing(null)}
                          onLook={
                            openLook
                              ? (question) =>
                                  openLook({ file, start: target, end: target }, question)
                              : undefined
                          }
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
