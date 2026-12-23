import type { CommentThread } from '../types';
import { Check, ChevronDown, ChevronRight, UnfoldVertical } from 'lucide-react';

import type { DiffLine } from '../../types/diff';
import type { WholeChangeProps } from '../components/diff/DesktopWholeChange';
import { getFileElementId } from '../utils/domUtils';

import { FileStep } from './FileStep';
import type { SyntaxTheme } from './ui';

/** Every changed file in one scroll, like the desktop's, condensed to one column of code. */
export function MobileWholeChange({
  files,
  renderedFiles,
  registerFile,
  chunksOf,
  collapsedFiles,
  onToggleCollapsed,
  onExpand,
  viewedFiles,
  onToggleViewed,
  threads,
  syntaxTheme,
  onTap,
  onRemoveMessage,
}: WholeChangeProps & {
  viewedFiles: ReadonlySet<string>;
  onToggleViewed: (path: string) => void;
  threads: CommentThread[];
  syntaxTheme?: SyntaxTheme;
  onTap: (path: string, line: DiffLine) => void;
  onRemoveMessage: (threadId: string, messageId: string) => void;
}) {
  return files.map((file) => {
    const { path } = file;
    const isCollapsed = collapsedFiles.has(path);
    const isViewed = viewedFiles.has(path);
    const isRendered = renderedFiles.has(path);
    const folders = path.split('/');
    const name = folders.pop();
    const Chevron = isCollapsed ? ChevronRight : ChevronDown;
    return (
      <div
        key={path}
        id={getFileElementId(path)}
        data-file-path={path}
        data-rendered={isRendered}
        ref={(node) => registerFile(path, node)}
      >
        <header className="sticky top-0 z-10 flex items-center border-y border-github-border bg-github-bg-secondary">
          <button
            type="button"
            aria-expanded={!isCollapsed}
            onClick={() => onToggleCollapsed(path)}
            className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-2 text-left"
          >
            <Chevron size={18} className="shrink-0 text-github-text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-github-text-primary">
                {name}
              </span>
              {folders.length > 0 && (
                <span className="block truncate text-[13px] text-github-text-muted">
                  {folders.join('/')}
                </span>
              )}
            </span>
            <span className="shrink-0 font-mono text-[13px]">
              <span className="text-diff-addition-text">+{file.additions}</span>{' '}
              <span className="text-github-danger">−{file.deletions}</span>
            </span>
          </button>
          <button
            type="button"
            aria-label="Viewed"
            aria-pressed={isViewed}
            onClick={() => onToggleViewed(path)}
            className="grid place-items-center"
          >
            <span
              className={`grid h-6 w-6 place-items-center rounded-md border ${isViewed ? 'border-github-accent bg-github-accent text-white' : 'border-github-border'}`}
            >
              {isViewed && <Check size={16} />}
            </span>
          </button>
        </header>
        {!isCollapsed && !isRendered && <div className="h-96" />}
        {!isCollapsed &&
          isRendered &&
          (chunksOf(file).length > 0 ? chunksOf(file) : [null]).map((chunk, index) => (
            <div key={index}>
              {chunk && chunk.hiddenLinesBefore > 0 && (
                <button
                  type="button"
                  aria-label="Show more lines"
                  onClick={() => onExpand(file, chunk.originalIndices[0] ?? index)}
                  className="flex w-full items-center justify-center bg-github-bg-tertiary text-github-text-muted"
                >
                  <UnfoldVertical size={16} />
                </button>
              )}
              <FileStep
                path={path}
                chunks={chunk ? [chunk] : []}
                threads={threads}
                syntaxTheme={syntaxTheme}
                isCondensed
                onTap={(line) => onTap(path, line)}
                onRemoveMessage={onRemoveMessage}
              />
            </div>
          ))}
      </div>
    );
  });
}
