import type { DiffSelection } from '../types/diff.js';
import { DiffMode } from '../types/watch.js';
import { createDiffSelection } from '../utils/diffSelection.js';

export function isSpecialArg(arg: string): boolean {
  return arg === 'working' || arg === 'staged' || arg === '.';
}

/** Gets the diff the arguments ask for. Without a base, it's the one before the target. */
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

/** Gets which files to watch for a diff. */
export function determineDiffMode(
  { targetCommitish }: DiffSelection,
  compareWith?: string,
): DiffMode {
  // Two fixed commits never change. The working tree does, whatever it's compared with.
  if (compareWith && targetCommitish !== 'HEAD' && targetCommitish !== '.') {
    return DiffMode.SPECIFIC;
  }
  if (targetCommitish === 'working') return DiffMode.WORKING;
  if (targetCommitish === 'staged') return DiffMode.STAGED;
  if (targetCommitish === '.') return DiffMode.DOT;
  return DiffMode.DEFAULT;
}
