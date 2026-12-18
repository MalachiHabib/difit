import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

import type { DiffCommentThread } from '../types/diff.js';

import { keepSnapshot, snapshotWorkingTree } from './snapshot.js';

/** One press of Send to agent: what the reviewer was looking at when they sent. */
export type ReviewRound = {
  /** The send number, from 1. */
  n: number;
  sentAt: string;
  /** A commit holding the working tree at the send. If the snapshot failed, undefined. */
  snapshot?: string;
};

/** What a review keeps between launches. */
export type StoredReview = {
  threads: DiffCommentThread[];
  rounds: ReviewRound[];
};

const EMPTY: StoredReview = { threads: [], rounds: [] };

/**
 * Keeps each review's threads and rounds in the repository's git folder, so a relaunch, a crash or
 * a new port doesn't lose them. One file per worktree and diff selection.
 */
export class ReviewStore {
  private readonly dir: string | undefined;

  constructor(private readonly repoPath: string) {
    this.dir = reviewsDir(repoPath);
  }

  /** Gets the stored review for a diff selection. If there is none, returns an empty one. */
  read(selectionKey: string): StoredReview {
    const file = this.fileFor(selectionKey);
    if (!file) return structuredClone(EMPTY);
    try {
      const stored = JSON.parse(readFileSync(file, 'utf8')) as Partial<StoredReview>;
      return {
        threads: Array.isArray(stored.threads) ? stored.threads : [],
        rounds: Array.isArray(stored.rounds) ? stored.rounds : [],
      };
    } catch {
      return structuredClone(EMPTY);
    }
  }

  /** Saves a review, replacing the file in one step so a crash never leaves half of it. */
  write(selectionKey: string, review: StoredReview): void {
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

  /** Forgets a stored review, for `--clean`. */
  clear(selectionKey: string): void {
    const file = this.fileFor(selectionKey);
    if (file) rmSync(file, { force: true });
  }

  /** Records the working tree for a send and keeps it under refs/difit/. If that fails, returns undefined. */
  snapshot(selectionKey: string, n: number): string | undefined {
    const commit = snapshotWorkingTree(this.repoPath);
    if (commit) keepSnapshot(this.repoPath, `${this.nameFor(selectionKey)}/${n}`, commit);
    return commit;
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
  try {
    const dir = execFileSync('git', ['rev-parse', '--git-path', 'difit/reviews'], {
      cwd: repoPath,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim();
    return resolve(repoPath, dir);
  } catch {
    return undefined;
  }
}
