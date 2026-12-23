import { execFileSync } from 'node:child_process';
import { basename, dirname } from 'node:path';

const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'].includes(name),
  ),
);

export const git = (repoPath: string, args: string[], env?: NodeJS.ProcessEnv): string =>
  execFileSync('git', args, {
    cwd: repoPath,
    encoding: 'utf8',
    env: { ...cleanEnv, ...env },
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  }).trim();

export function tryGit(repoPath: string, args: string[]): string | undefined {
  try {
    return git(repoPath, args) || undefined;
  } catch {
    return undefined;
  }
}

export const sharedGitDir = (repoPath: string): string | undefined =>
  tryGit(repoPath, ['rev-parse', '--path-format=absolute', '--git-common-dir']);

export function mainWorktreePath(repoPath: string): string {
  const gitDir = sharedGitDir(repoPath);
  if (!gitDir) return repoPath;
  return basename(gitDir) === '.git' ? dirname(gitDir) : gitDir;
}
