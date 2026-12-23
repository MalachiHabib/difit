import type { DiffSelection } from '../types/diff.js';
import { DiffMode } from '../types/watch.js';
import { createDiffSelection } from '../utils/diffSelection.js';

export function isSpecialArg(arg: string): boolean {
  return arg === 'working' || arg === 'staged' || arg === '.';
}

export function resolveDiffSelection(
  commitish: string,
  compareWith?: string,
  mergeBase?: boolean,
): DiffSelection {
  let baseCommitish: string;

  if (compareWith) {
    baseCommitish = compareWith;
  } else if (commitish === 'working') {
    baseCommitish = 'staged';
  } else if (isSpecialArg(commitish)) {
    baseCommitish = 'HEAD';
  } else {
    baseCommitish = commitish + '^';
  }

  return createDiffSelection(baseCommitish, commitish, mergeBase ? 'merge-base' : undefined);
}

export function determineDiffMode(
  { targetCommitish }: DiffSelection,
  compareWith?: string,
): DiffMode {
  if (compareWith && targetCommitish !== 'HEAD' && targetCommitish !== '.') {
    return DiffMode.SPECIFIC;
  }
  if (targetCommitish === 'working') return DiffMode.WORKING;
  if (targetCommitish === 'staged') return DiffMode.STAGED;
  if (targetCommitish === '.') return DiffMode.DOT;
  return DiffMode.DEFAULT;
}
