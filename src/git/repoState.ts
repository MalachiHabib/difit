import { git, tryGit } from './git.js';

/** Where the branch under review is in git. */
export interface RepoState {
  branch: string;
  /** Whether anything in the working tree isn't committed yet. */
  isDirty: boolean;
  /** Whether a remote has the latest commit. */
  isPushed: boolean;
  /** Whether there's a branch to push, a remote to push it to, and something it doesn't have. */
  canPush: boolean;
}

/** Gets the commit the working tree is on. If there is none yet, returns undefined. */
export const headCommit = (repoPath: string): string | undefined =>
  tryGit(repoPath, ['rev-parse', '--verify', '-q', 'HEAD']);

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
