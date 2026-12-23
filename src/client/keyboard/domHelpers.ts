import type { DiffSide } from '../../types/diff';
import type { CursorPosition, ViewMode } from './types';

export function getElementId(position: CursorPosition, viewMode: ViewMode): string {
  const baseId = `file-${position.fileIndex}-chunk-${position.chunkIndex}-line-${position.lineIndex}`;
  return viewMode === 'split' ? `${baseId}-${position.side}` : baseId;
}

export function getCommentKey(filePath: string, lineNumber: number, side?: DiffSide): string {
  return `${filePath}:${lineNumber}:${side ?? 'any'}`;
}
