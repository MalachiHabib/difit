import { execFileSync } from 'child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

/** The lines a change touched in one file, on the new side. */
export type FileChange = {
  path: string;
  /** Line ranges on the new side, inclusive. A pure deletion marks the line it happened before. */
  ranges: { start: number; end: number }[];
  added: number;
  removed: number;
};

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

/**
 * Records the working tree as it is now, new files included, as a commit that no branch points
 * at. It works on a copy of the index, so the user's staging area is left alone. If the folder
 * isn't a git repository, returns undefined.
 */
export function snapshotWorkingTree(repoPath: string): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), 'reins-snapshot-'));
  try {
    const realIndex = resolve(repoPath, git(repoPath, ['rev-parse', '--git-path', 'index']));
    const index = join(dir, 'index');
    if (existsSync(realIndex)) copyFileSync(realIndex, index);
    const env = { GIT_INDEX_FILE: index };
    git(repoPath, ['add', '-A'], env);
    const tree = git(repoPath, ['write-tree'], env);
    const head = tryGit(repoPath, ['rev-parse', '--verify', '-q', 'HEAD']);
    return git(repoPath, [
      'commit-tree',
      tree,
      ...(head ? ['-p', head] : []),
      '-m',
      'reins snapshot',
    ]);
  } catch {
    return undefined;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Keeps a snapshot from being garbage collected, under refs/reins/. */
export function keepSnapshot(repoPath: string, name: string, commit: string): void {
  tryGit(repoPath, ['update-ref', `refs/reins/${name}`, commit]);
}

function tryGit(repoPath: string, args: string[]): string | undefined {
  try {
    return git(repoPath, args) || undefined;
  } catch {
    return undefined;
  }
}

/** Gets the patch between two snapshots, limited to the given paths if any, with `context` lines around each change. */
export function patchBetween(
  repoPath: string,
  from: string,
  to: string,
  paths: string[] = [],
  context = 3,
) {
  return tryGit(repoPath, ['diff', '--no-color', `-U${context}`, from, to, '--', ...paths]) ?? '';
}

const HUNK = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** Reads which new-side lines each file's hunks touched from a unified patch. */
export function parseChanges(patch: string): FileChange[] {
  const files: FileChange[] = [];
  let current: FileChange | undefined;
  let newLine = 0;
  let runStart: number | undefined;

  const closeRun = (end: number) => {
    if (current && runStart !== undefined)
      current.ranges.push({ start: runStart, end: Math.max(runStart, end) });
    runStart = undefined;
  };

  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) {
      closeRun(newLine - 1);
      current = undefined;
      continue;
    }
    if (line.startsWith('+++ ')) {
      const path = line.slice(4).replace(/^b\//, '');
      current = { path, ranges: [], added: 0, removed: 0 };
      if (path !== '/dev/null') files.push(current);
      continue;
    }
    if (line.startsWith('--- ')) continue;
    const hunk = HUNK.exec(line);
    if (hunk) {
      closeRun(newLine - 1);
      newLine = Number(hunk[2]);
      continue;
    }
    if (!current) continue;
    if (line.startsWith('+')) {
      runStart ??= newLine;
      current.added += 1;
      newLine += 1;
    } else if (line.startsWith('-')) {
      runStart ??= newLine;
      current.removed += 1;
    } else {
      closeRun(newLine - 1);
      newLine += 1;
    }
  }
  closeRun(newLine - 1);
  return files;
}
