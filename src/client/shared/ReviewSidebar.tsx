import { Keyboard } from 'lucide-react';
import type { ComponentProps, MouseEvent } from 'react';

import { FileList } from '../diff/FileList';

interface ReviewSidebarProps extends ComponentProps<typeof FileList> {
  /** A round takes over the page, so the sidebar folds away. */
  isHidden: boolean;
  width: number;
  isResizing: boolean;
  onResizeStart: (event: MouseEvent) => void;
  onOpenHelp: () => void;
}

/** The file tree, with the handle that resizes it. */
export function ReviewSidebar({
  isHidden,
  width,
  isResizing,
  onResizeStart,
  onOpenHelp,
  ...fileList
}: ReviewSidebarProps) {
  return (
    <>
      <div
        className={`relative overflow-hidden ${!isResizing ? '!transition-all !duration-300 !ease-in-out' : ''}`}
        style={{
          width: isHidden ? '0px' : `${width}px`,
        }}
      >
        <aside
          id="file-tree-panel"
          className="relative flex flex-col overflow-y-auto border-r border-github-border bg-github-bg-secondary"
          style={{
            width: `${width}px`,
            minWidth: '200px',
            maxWidth: '600px',
            height: '100%',
          }}
        >
          <div className="flex-1 overflow-y-auto">
            <FileList {...fileList} />
          </div>
          <div className="p-4 border-t border-github-border flex justify-between items-center">
            <button
              onClick={onOpenHelp}
              className="flex items-center gap-1.5 text-github-text-secondary hover:text-github-text-primary transition-colors"
              title="Keyboard shortcuts (Shift+?)"
            >
              <Keyboard size={16} />
              <span className="text-sm">Shortcuts</span>
            </button>
          </div>
        </aside>
      </div>

      {!isHidden && (
        <div
          className={`bg-github-border hover:bg-github-text-muted cursor-col-resize ${!isResizing ? '!transition-all !duration-300 !ease-in-out' : ''}`}
          style={{ width: '4px' }}
          onMouseDown={onResizeStart}
          title="Drag to resize file list"
        />
      )}
    </>
  );
}
