import type { RepoState } from '../utils/commitRequest.js';

import { git } from './snapshot.js';

/** Gets the commit the working tree is on. If there is none yet, returns undefined. */
export function headCommit(repoPath: string): string | undefined {
  try {
    return git(repoPath, ['rev-parse', '--verify', '-q', 'HEAD']);
  } catch {
    return undefined;
  }
}

/** Reads where the checked-out branch is in git. If git can't say, returns null. */
export function readRepoState(repoPath: string): RepoState | null {
  try {
    const branch = git(repoPath, ['branch', '--show-current']);
    // Without the lock, reading never writes the index, which would look like a change to the watcher.
    const isDirty = git(repoPath, ['--no-optional-locks', 'status', '--porcelain']) !== '';
    const isPushed = git(repoPath, ['branch', '-r', '--contains', 'HEAD']) !== '';
    const canPush = branch !== '' && !isPushed && git(repoPath, ['remote']) !== '';
    return { branch, isDirty, isPushed, canPush };
  } catch {
    return null;
  }
}
