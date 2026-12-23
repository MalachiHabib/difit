import type { DiffFile, DiffLine } from '../../types/diff';
import type { MergedChunk } from './useExpandedLines';

import { isImageFile } from '../shared/imageUtils';

/** A file shown whole: its lines, or why it can't be shown. */
export type WholeFile =
  | { status: 'loading' }
  | { status: 'ready'; chunk: MergedChunk }
  | { status: 'unavailable'; reason: string };

/** Splits file text into lines, without the empty line after a final newline. */
export function splitFileLines(text: string): string[] {
  const lines = text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/** True when text has a NUL byte near the start, as git's own binary check does. */
export function looksBinary(text: string): boolean {
  return text.slice(0, 8000).includes('\u0000');
}

/**
 * Builds one chunk holding every line of the file as unchanged lines on the new side. Comments
 * on it anchor exactly as diff comments on the new side do.
 */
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

/**
 * Says why a file can't be shown whole, or undefined when it can. The whole file is read from the
 * target revision, so a stdin diff, a deleted file or an image has nothing to show.
 */
export function wholeFileUnavailableReason(
  file: Pick<DiffFile, 'path' | 'status'>,
  targetCommitish: string | undefined,
): string | undefined {
  if (!targetCommitish || targetCommitish === 'stdin') {
    return 'A diff read from stdin has no files to show whole.';
  }
  if (file.status === 'deleted') return 'This file was deleted.';
  if (isImageFile(file.path)) return 'Images show as a diff.';
  return undefined;
}

/** Turns the target revision's text into a whole file, or says why it can't be shown. */
export function wholeFileFromText(text: string): WholeFile {
  if (looksBinary(text)) {
    return { status: 'unavailable', reason: 'This is a binary file.' };
  }
  return { status: 'ready', chunk: buildWholeFileChunk(splitFileLines(text)) };
}
