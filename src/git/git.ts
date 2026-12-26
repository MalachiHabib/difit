import { execFileSync } from 'node:child_process';

const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'].includes(name),
  ),
);

export const DIFF_OUTPUT_ARGS = [
  '--src-prefix=a/',
  '--dst-prefix=b/',
  '--submodule=short',
  '--no-textconv',
  '--no-ext-diff',
  '--color=never',
];

const run = (repoPath: string, args: string[], maxBuffer: number, env?: NodeJS.ProcessEnv) =>
  execFileSync('git', args, {
    cwd: repoPath,
    encoding: 'utf8',
    env: { ...cleanEnv, ...env },
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer,
    windowsHide: true,
  });

export const git = (repoPath: string, args: string[], env?: NodeJS.ProcessEnv): string =>
  run(repoPath, args, 64 * 1024 * 1024, env).trim();

export const gitDiff = (repoPath: string, args: string[]): string =>
  run(repoPath, ['diff', ...DIFF_OUTPUT_ARGS, ...args], Infinity);

export function tryGit(repoPath: string, args: string[]): string | undefined {
  try {
    return git(repoPath, args) || undefined;
  } catch {
    return undefined;
  }
}

export const sharedGitDir = (repoPath: string): string | undefined =>
  tryGit(repoPath, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
