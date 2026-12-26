import type { DiffFile, DiffSide } from '../types/diff.js';

import type { NewComment } from './commentInput.js';
import { placeOf } from './comments.js';
import { isPlanPath } from './commentText.js';
import type { CommentPlace } from './model.js';

export type ReviewedFiles = {
  isAttached: (path: string) => boolean;
  find: (path: string) => Promise<DiffFile | undefined>;
  countLines: (file: DiffFile, side: DiffSide) => Promise<number | undefined>;
};

const isInDiff = ({ chunks }: DiffFile, { side, end }: CommentPlace): boolean =>
  chunks.some(({ oldStart, oldLines, newStart, newLines }) => {
    const [start, lines] = side === 'old' ? [oldStart, oldLines] : [newStart, newLines];
    return end >= start && end < start + lines;
  });

async function findProblem(
  place: CommentPlace,
  { isAttached, find, countLines }: ReviewedFiles,
): Promise<string | undefined> {
  if (isPlanPath(place.file) || isAttached(place.file)) return undefined;
  const file = await find(place.file);
  if (!file) return 'is not in a file of this review';
  if (file.path !== place.file) return `is in a file this review renames to ${file.path}`;
  if (place.side === 'new' && file.status === 'deleted') {
    return 'is on the new side of a deleted file, which only has an old side';
  }
  if (place.side === 'old' && file.status === 'added') {
    return 'is on the old side of an added file, which only has a new side';
  }
  if (isInDiff(file, place)) return undefined;
  const lines = await countLines(file, place.side);
  if (lines === undefined || place.end <= lines) return undefined;
  return `is past the end of the file, which has ${lines} line${lines === 1 ? '' : 's'}`;
}

export async function findPlaceWarnings(
  added: NewComment[],
  files: ReviewedFiles,
): Promise<string[]> {
  const warnings: string[] = [];
  for (const { isReply, on } of added) {
    if (isReply || !on || on === 'review') continue;
    const problem = await findProblem(on, files);
    if (!problem) continue;
    warnings.push(`${placeOf({ on })} ${problem}. The comment is saved, but shows on no line.`);
  }
  return warnings;
}
