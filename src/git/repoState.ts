import { git, tryGit } from './git.js';

export interface RepoState {
  branch: string;
  isDirty: boolean;
  isPushed: boolean;
  canPush: boolean;
}

export const headCommit = (repoPath: string): string | undefined =>
  tryGit(repoPath, ['rev-parse', '--verify', '-q', 'HEAD']);

export function readRepoState(repoPath: string): RepoState | null {
  try {
    const branch = git(repoPath, ['branch', '--show-current']);
    const isDirty = git(repoPath, ['--no-optional-locks', 'status', '--porcelain']) !== '';
    const isPushed = git(repoPath, ['branch', '-r', '--contains', 'HEAD']) !== '';
    const canPush = branch !== '' && !isPushed && git(repoPath, ['remote']) !== '';
    return { branch, isDirty, isPushed, canPush };
  } catch {
    return null;
  }
}
