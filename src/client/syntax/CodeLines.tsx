import type { ReactNode } from 'react';

import type { DiffLine } from '../../types/diff';
import type { AppearanceSettings } from '../settings/appearanceSettings';
import { EnhancedPrismSyntaxHighlighter } from './EnhancedPrismSyntaxHighlighter';

const LINE_TONES: Partial<Record<DiffLine['type'], string>> = {
  add: 'border-diff-addition-border bg-diff-addition-bg',
  delete: 'border-github-danger bg-diff-deletion-bg',
};

/** Code as a block: wrapped, with a coloured edge for what changed. Lines can take a tap. */
export function CodeLines({
  lines,
  file,
  syntaxTheme,
  isCondensed = false,
  onTap,
  after,
}: {
  lines: DiffLine[];
  file: string;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  /** Tighter, with line numbers, and no frame of its own. */
  isCondensed?: boolean;
  onTap?: (line: DiffLine) => void;
  /** Goes under a line, like the comments on it. */
  after?: (line: DiffLine) => ReactNode;
}) {
  return (
    <div
      className={`font-mono ${isCondensed ? 'text-xs leading-5' : 'overflow-hidden rounded-2xl border border-github-border text-[13px] leading-6'}`}
    >
      {lines.map((line, index) => {
        const look = `flex w-full border-l-4 text-left ${isCondensed ? 'pr-2' : 'px-3'} ${LINE_TONES[line.type] ?? 'border-transparent'}`;
        const code = (
          <>
            {isCondensed && (
              <span className="w-9 shrink-0 select-none pr-2 text-right text-[10px] text-github-text-muted">
                {line.newLineNumber ?? line.oldLineNumber}
              </span>
            )}
            <EnhancedPrismSyntaxHighlighter
              code={line.content || ' '}
              filename={file}
              syntaxTheme={syntaxTheme}
              className="min-w-0 flex-1 whitespace-pre-wrap break-words [&_code]:!bg-transparent [&_pre]:m-0 [&_pre]:!bg-transparent [&_pre]:p-0"
            />
          </>
        );
        return (
          <div key={index}>
            {onTap ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => onTap(line)}
                onKeyDown={(event) => event.key === 'Enter' && onTap(line)}
                className={`${look} active:bg-[#8957e5]/20`}
              >
                {code}
              </div>
            ) : (
              <div className={look}>{code}</div>
            )}
            {after?.(line)}
          </div>
        );
      })}
    </div>
  );
}
