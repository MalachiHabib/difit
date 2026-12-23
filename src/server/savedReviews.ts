import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { git } from './snapshot.js';
import { getUserConfigPath } from './user-config.js';

/** What reins has saved in one repository, over all its worktrees. */
export type SavedReviews = {
  /** The git folder its worktrees share. */
  gitDir: string;
  /** The files that hold comments and rounds. */
  files: string[];
  /** The refs that keep the code as it was at each round. */
  refs: string[];
};

const reposFile = () => join(dirname(getUserConfigPath()), 'repos.json');

function sharedGitDir(repoPath: string): string | undefined {
  try {
    return git(repoPath, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  } catch {
    return undefined;
  }
}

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

/** Notes that a repository has reviews, so `reins clean` can find them from anywhere. */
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
  } catch {
    // The repository was moved or deleted, and its reviews went with it.
  }
  return { gitDir, files, refs };
}

/** Finds what reins saved in every repository it has opened, and in the one at `repoPath`. */
export function findSavedReviews(repoPath: string): SavedReviews[] {
  const here = sharedGitDir(repoPath);
  return [...new Set([...readRepos(), ...(here ? [here] : [])])]
    .map(savedIn)
    .filter(({ files, refs }) => files.length > 0 || refs.length > 0);
}

/** Deletes saved reviews for good, and forgets the repositories. */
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
