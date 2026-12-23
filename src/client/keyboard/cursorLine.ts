import type { DiffFile } from '../../types/diff';
import type { CursorPosition } from './types';

export interface CursorLine {
  path: string;
  deletedLine?: number;
  newLine?: number;
}

export function cursorLineAt(
  position: CursorPosition,
  files: readonly DiffFile[],
): CursorLine | null {
  const file = files[position.fileIndex];
  const lines = file?.chunks[position.chunkIndex]?.lines;
  const line = lines?.[position.lineIndex];
  if (!file || !lines || !line) return null;
  if (line.type !== 'delete') return { path: file.path, newLine: line.newLineNumber };

  const nearest =
    lines.slice(position.lineIndex).find((other) => other.newLineNumber !== undefined) ??
    lines
      .slice(0, position.lineIndex)
      .reverse()
      .find((other) => other.newLineNumber !== undefined);
  return { path: file.path, deletedLine: line.oldLineNumber, newLine: nearest?.newLineNumber };
}

export function findCursorLine(
  target: CursorLine,
  position: CursorPosition,
  files: readonly DiffFile[],
): CursorPosition | null {
  const file = files[position.fileIndex];
  if (file?.path !== target.path) return null;

  let closest: CursorPosition | null = null;
  let closestDistance = Infinity;
  for (const [chunkIndex, chunk] of file.chunks.entries()) {
    for (const [lineIndex, line] of chunk.lines.entries()) {
      const isDeleted = line.type === 'delete';
      if (isDeleted && target.deletedLine !== undefined) {
        if (line.oldLineNumber === target.deletedLine) {
          return { ...position, chunkIndex, lineIndex };
        }
      }
      if (isDeleted || line.newLineNumber === undefined || target.newLine === undefined) continue;
      const distance = Math.abs(line.newLineNumber - target.newLine);
      if (distance < closestDistance) {
        closestDistance = distance;
        closest = { ...position, chunkIndex, lineIndex };
      }
    }
  }
  return closest;
}
