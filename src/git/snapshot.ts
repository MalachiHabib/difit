import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import type { DiffChunk, DiffFile, FileChange } from '../types/diff.js';

import { git, gitDiff, tryGit } from './git.js';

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

export function keepSnapshot(repoPath: string, name: string, commit: string): void {
  tryGit(repoPath, ['update-ref', `refs/reins/${name}`, commit]);
}

export function patchBetween(
  repoPath: string,
  from: string,
  to: string,
  paths: string[] = [],
  context = 3,
) {
  try {
    return gitDiff(repoPath, [`-U${context}`, from, to, '--', ...paths]);
  } catch {
    return '';
  }
}

export function changedLines(files: DiffFile[]): FileChange[] {
  return files
    .filter(({ status }) => status !== 'deleted')
    .map(({ path, chunks, additions, deletions }) => ({
      path,
      ranges: chunks.flatMap(changedRanges),
      added: additions,
      removed: deletions,
    }))
    .filter(({ ranges }) => ranges.length > 0);
}

function changedRanges({ newStart, lines }: DiffChunk): FileChange['ranges'] {
  const ranges: FileChange['ranges'] = [];
  let newLine = newStart;
  let runStart: number | undefined;

  const closeRun = () => {
    if (runStart !== undefined)
      ranges.push({ start: runStart, end: Math.max(runStart, newLine - 1) });
    runStart = undefined;
  };

  for (const { type } of lines) {
    if (type === 'normal') closeRun();
    else runStart ??= newLine;
    if (type !== 'delete') newLine += 1;
  }
  closeRun();
  return ranges;
}
