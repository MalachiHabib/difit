import type { DiffFile } from '../../types/diff';
import { getCommentKey } from './domHelpers';
import { hasContentOnSide } from './lineHelpers';

import type { CommentNavigationItem, CursorPosition, ViewMode } from './types';

function hasCommentAtPosition(
  filePath: string,
  line: DiffFile['chunks'][number]['lines'][number],
  commentIndex: Map<string, CommentNavigationItem[]>,
): boolean {
  const keys: string[] = [];

  if (line.oldLineNumber !== undefined) {
    keys.push(getCommentKey(filePath, line.oldLineNumber, 'old'));
    keys.push(getCommentKey(filePath, line.oldLineNumber));
  }

  if (line.newLineNumber !== undefined) {
    keys.push(getCommentKey(filePath, line.newLineNumber, 'new'));
    keys.push(getCommentKey(filePath, line.newLineNumber));
  }

  return keys.some((key) => commentIndex.has(key));
}

export function createNavigationFilters(
  files: DiffFile[],
  commentIndex: Map<string, CommentNavigationItem[]>,
  viewMode: ViewMode,
  reviewedFiles?: Set<string>,
) {
  return {
    line: (pos: CursorPosition): boolean => {
      const file = files[pos.fileIndex];
      if (!file) return false;

      if (reviewedFiles?.has(file.path)) return false;

      return viewMode === 'unified' || hasContentOnSide(pos, files);
    },

    chunk: (pos: CursorPosition): boolean => {
      const file = files[pos.fileIndex];
      if (!file) return false;

      if (reviewedFiles?.has(file.path)) return false;

      const line = file.chunks[pos.chunkIndex]?.lines[pos.lineIndex];
      if (!line || line.type === 'normal') return false;

      if (pos.lineIndex === 0) return true;

      const prevLine = file.chunks[pos.chunkIndex]?.lines[pos.lineIndex - 1];
      return !prevLine || prevLine.type === 'normal';
    },

    comment: (pos: CursorPosition): boolean => {
      const file = files[pos.fileIndex];
      if (!file) return false;

      if (reviewedFiles?.has(file.path)) return false;

      const line = file.chunks[pos.chunkIndex]?.lines[pos.lineIndex];
      if (!line) return false;

      return hasCommentAtPosition(file.path, line, commentIndex);
    },

    file: (pos: CursorPosition): boolean => {
      return pos.chunkIndex === 0 && pos.lineIndex === 0;
    },
  };
}
