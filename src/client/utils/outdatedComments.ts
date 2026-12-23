import type { CommentPlace } from '../../review/model';
import type { DiffFile } from '../../types/diff';

export interface FileLineIndex {
  old: Map<number, string>;
  new: Map<number, string>;
}

function trimTrailingWhitespace(line: string): string {
  return line.replace(/[ \t]+$/, '');
}

function splitSnapshot(content: string): string[] {
  return content.replace(/\r\n/g, '\n').split('\n').map(trimTrailingWhitespace);
}

export function buildFileLineIndex(file: DiffFile): FileLineIndex {
  const oldIndex = new Map<number, string>();
  const newIndex = new Map<number, string>();

  for (const chunk of file.chunks) {
    for (const line of chunk.lines) {
      if (line.oldLineNumber !== undefined) {
        oldIndex.set(line.oldLineNumber, line.content);
      }
      if (line.newLineNumber !== undefined) {
        newIndex.set(line.newLineNumber, line.content);
      }
    }
  }

  return { old: oldIndex, new: newIndex };
}

/** Whether the lines at a place no longer read as `code` did when the comment was written. */
export function isOutdated(
  { side, start, end }: CommentPlace,
  code: string | undefined,
  index: FileLineIndex | undefined,
): boolean {
  if (code === undefined) return false;
  if (!index) return true;

  const sideIndex = side === 'old' ? index.old : index.new;
  const snapshotLines = splitSnapshot(code);

  for (let i = 0; i <= end - start; i++) {
    const current = sideIndex.get(start + i);
    if (current === undefined) continue;
    const expected = snapshotLines[i] ?? '';
    if (trimTrailingWhitespace(current) !== expected) return true;
  }

  return false;
}
