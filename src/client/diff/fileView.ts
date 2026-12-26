import type { DiffFile, DiffLine } from '../../types/diff';
import type { MergedChunk } from './useExpandedLines';

import { isImageFile } from '../shared/imageUtils';

export type WholeFile =
  | { status: 'loading' }
  | { status: 'ready'; chunk: MergedChunk }
  | { status: 'unavailable'; reason: string };

export function splitFileLines(text: string): string[] {
  const lines = text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

export function looksBinary(text: string): boolean {
  return text.slice(0, 8000).includes('\u0000');
}

export function buildWholeFileChunk(lines: readonly string[]): MergedChunk {
  const diffLines: DiffLine[] = lines.map((content, index) => ({
    type: 'normal',
    content,
    newLineNumber: index + 1,
  }));
  return {
    header: '',
    oldStart: 0,
    oldLines: 0,
    newStart: 1,
    newLines: lines.length,
    lines: diffLines,
    originalIndices: [0],
    hiddenLinesBefore: 0,
    hiddenLinesAfter: 0,
  };
}

export const PIPED_DIFF_REASON =
  'This review was opened from a piped diff, so only the changed lines are available.';

export const isPipedDiff = (targetCommitish: string | undefined): boolean =>
  !targetCommitish || targetCommitish === 'stdin';

export function wholeFileUnavailableReason(
  file: Pick<DiffFile, 'path' | 'status'>,
  targetCommitish: string | undefined,
): string | undefined {
  if (isPipedDiff(targetCommitish)) return PIPED_DIFF_REASON;
  if (file.status === 'deleted') return 'This file was deleted.';
  if (isImageFile(file.path)) return 'Images show as a diff.';
  return undefined;
}

export function wholeFileFromText(text: string): WholeFile {
  if (looksBinary(text)) {
    return { status: 'unavailable', reason: 'This is a binary file.' };
  }
  return { status: 'ready', chunk: buildWholeFileChunk(splitFileLines(text)) };
}
