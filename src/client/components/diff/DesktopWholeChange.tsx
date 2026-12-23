import type { ReactNode, RefObject } from 'react';

import type { DiffFile } from '../../../types/diff';
import type { MergedChunk } from '../../hooks/useExpandedLines';
import { getFileElementId } from '../../utils/domUtils';

/** The whole change, file by file. The desktop and the phone draw it their own way from this. */
export type WholeChangeProps = {
  files: DiffFile[];
  /** Files near the screen: the rest aren't drawn until you get close. */
  renderedFiles: ReadonlySet<string>;
  registerFile: (path: string, node: HTMLDivElement | null) => void;
  /** A file's changes, with the lines you asked to see around them. */
  chunksOf: (file: DiffFile) => MergedChunk[];
  collapsedFiles: ReadonlySet<string>;
  onToggleCollapsed: (path: string) => void;
  /** Shows more lines above a chunk. */
  onExpand: (file: DiffFile, chunkIndex: number) => void;
};

/** Every changed file in one scroll, next to the file tree. */
export function DesktopWholeChange({
  files,
  renderedFiles,
  registerFile,
  scrollRef,
  isHidden,
  hoveredIndexRef,
  onLoad,
  renderFile,
  children,
}: Pick<WholeChangeProps, 'files' | 'renderedFiles' | 'registerFile'> & {
  scrollRef: RefObject<HTMLElement | null>;
  /** Kept in the page while a round or the diagrams are on screen, so it keeps its place. */
  isHidden: boolean;
  /** The file under the mouse, for the keyboard. */
  hoveredIndexRef: RefObject<number | null>;
  onLoad: (path: string) => void;
  renderFile: (file: DiffFile, index: number) => ReactNode;
  /** What comes above the first file, and scrolls with them. */
  children?: ReactNode;
}) {
  return (
    <main ref={scrollRef} className={`flex-1 overflow-y-auto ${isHidden ? 'hidden' : ''}`}>
      {children}
      {files.map((file, fileIndex) => {
        const isRendered = renderedFiles.has(file.path);
        return (
          <div
            key={file.path}
            id={getFileElementId(file.path)}
            data-file-path={file.path}
            data-rendered={isRendered ? 'true' : 'false'}
            ref={(node) => registerFile(file.path, node)}
            className="mb-6"
            onMouseEnter={() => {
              hoveredIndexRef.current = fileIndex;
            }}
            onMouseLeave={() => {
              if (hoveredIndexRef.current === fileIndex) {
                hoveredIndexRef.current = null;
              }
            }}
          >
            {isRendered ? (
              renderFile(file, fileIndex)
            ) : (
              <div className="bg-github-bg-secondary border border-github-border rounded-md px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs uppercase tracking-wide text-github-text-muted">
                      Deferred Rendering
                    </div>
                    <div className="text-sm font-mono text-github-text-primary truncate">
                      {file.path}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLoad(file.path)}
                    className="px-3 py-1.5 text-xs rounded border border-github-border text-github-text-secondary hover:text-github-text-primary hover:bg-github-bg-tertiary"
                  >
                    Load now
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </main>
  );
}
