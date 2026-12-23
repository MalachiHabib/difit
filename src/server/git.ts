import { execFileSync } from 'node:child_process';
import { basename, dirname } from 'node:path';

// Git sets these inside hooks; drop them so the repository is always the one at repoPath.
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'].includes(name),
  ),
);

/** Runs git in a repository and returns what it prints. If git fails, throws. */
export const git = (repoPath: string, args: string[], env?: NodeJS.ProcessEnv): string =>
  execFileSync('git', args, {
    cwd: repoPath,
    encoding: 'utf8',
    env: { ...cleanEnv, ...env },
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  }).trim();

/** Runs git in a repository. If git fails or prints nothing, returns undefined. */
export function tryGit(repoPath: string, args: string[]): string | undefined {
  try {
    return git(repoPath, args) || undefined;
  } catch {
    return undefined;
  }
}

/** Gets the git folder every worktree of a repository shares. If git can't say, returns undefined. */
export const sharedGitDir = (repoPath: string): string | undefined =>
  tryGit(repoPath, ['rev-parse', '--path-format=absolute', '--git-common-dir']);

/** Gets the main worktree's path, so every worktree of a repo shares settings. If git can't say, returns the given path. */
export function mainWorktreePath(repoPath: string): string {
  const gitDir = sharedGitDir(repoPath);
  if (!gitDir) return repoPath;
  return basename(gitDir) === '.git' ? dirname(gitDir) : gitDir;
}
