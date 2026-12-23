import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

import { tryGit } from '../git/git.js';
import { keepSnapshot, snapshotWorkingTree } from '../git/snapshot.js';

import type { ReviewContents } from './model.js';
import { fromOldFormat, type OldReview } from './oldFormat.js';

export type SavedReview = ReviewContents & {
  sends: number;
};

const nothingSaved = (): SavedReview => ({
  comments: [],
  rounds: [],
  looks: [],
  hidden: [],
  sends: 0,
});

export class ReviewStore {
  private readonly dir: string | undefined;

  constructor(private readonly repoPath: string) {
    this.dir = reviewsDir(repoPath);
  }

  read(selectionKey: string): SavedReview {
    const file = this.fileFor(selectionKey);
    if (!file || !existsSync(file)) return nothingSaved();
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Partial<SavedReview> | OldReview;
      return 'threads' in saved ? fromOldFormat(saved) : { ...nothingSaved(), ...saved };
    } catch (error) {
      console.error('Failed to read the saved review:', error);
      return nothingSaved();
    }
  }

  write(selectionKey: string, review: SavedReview): void {
    const file = this.fileFor(selectionKey);
    if (!file || !this.dir) return;
    try {
      mkdirSync(this.dir, { recursive: true });
      const temp = `${file}.tmp`;
      writeFileSync(temp, JSON.stringify(review, null, 2));
      renameSync(temp, file);
    } catch (error) {
      console.error('Failed to save the review:', error);
    }
  }

  clear(selectionKey: string): void {
    const file = this.fileFor(selectionKey);
    if (file) rmSync(file, { force: true });
  }

  snapshot(selectionKey: string, label: string | number): string | undefined {
    const commit = snapshotWorkingTree(this.repoPath);
    if (commit) keepSnapshot(this.repoPath, `${this.nameFor(selectionKey)}/${label}`, commit);
    return commit;
  }

  snapshotNow(): string | undefined {
    return snapshotWorkingTree(this.repoPath);
  }

  private nameFor(selectionKey: string): string {
    return createHash('sha256')
      .update(`${this.repoPath}\n${selectionKey}`)
      .digest('hex')
      .slice(0, 16);
  }

  private fileFor(selectionKey: string): string | undefined {
    return this.dir ? join(this.dir, `${this.nameFor(selectionKey)}.json`) : undefined;
  }
}

function reviewsDir(repoPath: string): string | undefined {
  const dir = tryGit(repoPath, ['rev-parse', '--git-path', 'reins/reviews']);
  return dir && resolve(repoPath, dir);
}
