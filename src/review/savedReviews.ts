import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { git, sharedGitDir } from '../git/git.js';
import { getUserConfigPath } from '../utils/user-config.js';

export type SavedReviews = {
  gitDir: string;
  files: string[];
  refs: string[];
};

const reposFile = () => join(dirname(getUserConfigPath()), 'repos.json');

function readRepos(): string[] {
  try {
    const repos: unknown = JSON.parse(readFileSync(reposFile(), 'utf8'));
    return Array.isArray(repos) ? repos.filter((repo) => typeof repo === 'string') : [];
  } catch {
    return [];
  }
}

function writeRepos(repos: string[]): void {
  const file = reposFile();
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(repos, null, 2)}\n`);
  renameSync(temp, file);
}

export function rememberRepo(repoPath: string): void {
  const gitDir = sharedGitDir(repoPath);
  if (!gitDir) return;
  const repos = readRepos();
  if (repos.includes(gitDir)) return;
  try {
    writeRepos([...repos, gitDir]);
  } catch (error) {
    console.error('Failed to save the list of repositories:', error);
  }
}

function list(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}

function savedIn(gitDir: string): SavedReviews {
  const worktrees = join(gitDir, 'worktrees');
  const folders = [gitDir, ...list(worktrees).map((name) => join(worktrees, name))];
  const files = folders.flatMap((folder) => {
    const reviews = join(folder, 'reins', 'reviews');
    return list(reviews).map((name) => join(reviews, name));
  });
  let refs: string[] = [];
  try {
    refs = git(gitDir, ['--git-dir', gitDir, 'for-each-ref', '--format=%(refname)', 'refs/reins/'])
      .split('\n')
      .filter(Boolean);
  } catch {}
  return { gitDir, files, refs };
}

export function findSavedReviews(repoPath: string): SavedReviews[] {
  const here = sharedGitDir(repoPath);
  return [...new Set([...readRepos(), ...(here ? [here] : [])])]
    .map(savedIn)
    .filter(({ files, refs }) => files.length > 0 || refs.length > 0);
}

export function deleteSavedReviews(saved: SavedReviews[]): void {
  for (const { gitDir, files, refs } of saved) {
    for (const file of files) rmSync(file, { force: true });
    if (refs.length === 0) continue;
    execFileSync('git', ['--git-dir', gitDir, 'update-ref', '--stdin'], {
      input: refs.map((ref) => `delete ${ref}\n`).join(''),
      stdio: ['pipe', 'ignore', 'pipe'],
      windowsHide: true,
    });
  }
  rmSync(reposFile(), { force: true });
}
