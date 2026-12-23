import type { DiffFile } from '../../types/diff';
import type { CursorPosition } from './types';

function getLineType(
  position: CursorPosition,
  files: DiffFile[],
): 'add' | 'delete' | 'normal' | null {
  const line = files[position.fileIndex]?.chunks[position.chunkIndex]?.lines[position.lineIndex];
  if (!line) return null;

  if (line.type === 'add' || line.type === 'delete' || line.type === 'normal') {
    return line.type;
  }
  return null;
}

export function hasContentOnSide(position: CursorPosition, files: DiffFile[]): boolean {
  const lineType = getLineType(position, files);
  if (!lineType) return false;

  if (lineType === 'normal') return true;
  if (lineType === 'delete') return position.side === 'left';
  if (lineType === 'add') return position.side === 'right';
  return false;
}

export function fixSide(position: CursorPosition, files: DiffFile[]): CursorPosition {
  if (!hasContentOnSide(position, files)) {
    return { ...position, side: position.side === 'left' ? 'right' : 'left' };
  }
  return position;
}
