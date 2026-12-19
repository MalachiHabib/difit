import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { DiffChunk, DiffLine } from '../../types/diff';
import { sideBySide } from '../utils/askReview';

import { EnhancedPrismSyntaxHighlighter } from './EnhancedPrismSyntaxHighlighter';
import type { AppearanceSettings } from './SettingsModal';

const CODE =
  'min-w-0 flex-1 whitespace-pre-wrap break-all px-3 [&_code]:!bg-transparent [&_pre]:m-0 [&_pre]:!bg-transparent [&_pre]:p-0';

/** Whether an element is at least `min` pixels wide, kept up to date as it resizes. */
function useWide<T extends HTMLElement>(min: number) {
  const ref = useRef<T>(null);
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWide(entry.contentRect.width >= min);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [min]);
  return [ref, wide] as const;
}

type Props = {
  chunks: DiffChunk[];
  file: string;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  /** The lines the ask is on, on the new side, marked in the gutter. */
  mark?: { start: number; end: number };
  /** The ask's lines were removed: show them struck through, with nothing in their place. */
  gone?: boolean;
};

/**
 * A stretch of code before and after a round, with line numbers and syntax colour. Side by side
 * when there's room, one column otherwise.
 */
export function AskCode({ chunks, file, syntaxTheme, mark, gone }: Props) {
  const [ref, roomy] = useWide<HTMLDivElement>(820);
  // Code that didn't change reads best once, in one column.
  const still = chunks.every((chunk) => chunk.lines.every((line) => line.type === 'normal'));
  const wide = roomy && !still;
  const marked = (line: DiffLine | undefined) =>
    mark !== undefined &&
    line?.newLineNumber !== undefined &&
    line.type !== 'delete' &&
    line.newLineNumber >= mark.start &&
    line.newLineNumber <= mark.end;
  const code = (line: DiffLine) => (
    <EnhancedPrismSyntaxHighlighter
      code={line.content || ' '}
      filename={file}
      syntaxTheme={syntaxTheme}
      className={`${CODE} ${gone && line.type === 'delete' && line.content.trim() ? 'line-through decoration-github-danger/70' : ''}`}
    />
  );
  return (
    <div
      ref={ref}
      className="overflow-hidden rounded-lg border border-github-border bg-github-bg-primary font-mono text-[12.5px] leading-[22px]"
    >
      {wide && (
        <div className="grid grid-cols-2 border-b border-github-border bg-github-bg-secondary text-[11px] font-sans text-github-text-muted">
          <span className="px-3 py-1">Before</span>
          <span className="border-l border-github-border px-3 py-1">After</span>
        </div>
      )}
      {chunks.map((chunk, index) => (
        <div key={`${chunk.header}-${index}`}>
          {index > 0 && <Gap />}
          {wide ? (
            <SplitRows lines={chunk.lines} code={code} marked={marked} gone={gone} />
          ) : (
            <UnifiedRows
              lines={chunk.lines}
              code={code}
              marked={marked}
              gone={gone}
              still={still}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function Gap() {
  return (
    <div className="border-y border-github-border bg-github-bg-tertiary px-3 text-[11px] leading-5 text-github-text-muted">
      ⋯
    </div>
  );
}

const tone = (line: DiffLine | undefined) =>
  line?.type === 'add'
    ? 'bg-diff-addition-bg'
    : line?.type === 'delete'
      ? 'bg-diff-deletion-bg'
      : '';

function Gutter({ n, marked }: { n?: number; marked?: boolean }) {
  return (
    <span
      className={`w-11 shrink-0 select-none pr-2 text-right text-github-text-muted ${
        marked ? 'shadow-[inset_3px_0_#a371f7] text-[#a371f7]' : ''
      }`}
    >
      {n ?? ''}
    </span>
  );
}

type RowsProps = {
  lines: DiffLine[];
  code: (line: DiffLine) => ReactNode;
  marked: (line: DiffLine | undefined) => boolean;
  gone?: boolean;
};

function SplitRows({ lines, code, marked, gone }: RowsProps) {
  const rows = sideBySide(lines);
  // With the ask's lines removed, the empty after side says so once, beside the first of them.
  const firstEmpty = rows.findIndex((row) => row.left?.type === 'delete' && !row.right);
  return (
    <>
      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-2">
          <div className={`flex min-w-0 ${tone(row.left)}`}>
            {row.left && (
              <>
                <Gutter n={row.left.oldLineNumber} />
                {code(row.left)}
              </>
            )}
          </div>
          <div
            className={`flex min-w-0 border-l border-github-border ${
              row.right ? tone(row.right) : row.left ? 'bg-github-bg-secondary' : ''
            }`}
          >
            {row.right ? (
              <>
                <Gutter n={row.right.newLineNumber} marked={marked(row.right)} />
                {code(row.right)}
              </>
            ) : (
              gone &&
              index === firstEmpty && (
                <span className="px-3 font-sans text-xs italic text-github-text-muted">
                  nothing replaces them
                </span>
              )
            )}
          </div>
        </div>
      ))}
    </>
  );
}

function UnifiedRows({ lines, code, marked, gone, still }: RowsProps & { still?: boolean }) {
  const lastDelete = lines.map((line) => line.type).lastIndexOf('delete');
  return (
    <>
      {lines.map((line, index) => (
        <div key={index}>
          <div className={`flex ${tone(line)}`}>
            {!still && <Gutter n={line.oldLineNumber} />}
            <Gutter n={line.newLineNumber} marked={marked(line)} />
            <span
              className={`w-4 shrink-0 select-none ${line.type === 'add' ? 'text-github-accent' : 'text-github-danger'}`}
            >
              {line.type === 'add' ? '+' : line.type === 'delete' ? '−' : ' '}
            </span>
            {code(line)}
          </div>
          {gone && index === lastDelete && lines[index + 1]?.type !== 'add' && (
            <div className="bg-github-bg-secondary py-0.5 pl-[6.5rem] font-sans text-xs italic text-github-text-muted">
              nothing replaces them
            </div>
          )}
        </div>
      ))}
    </>
  );
}
