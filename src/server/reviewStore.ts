import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

import type { DiffCommentThread } from '../types/diff.js';
import type { Look } from '../types/look.js';

import { keepSnapshot, snapshotWorkingTree } from './snapshot.js';

/** One press of Send to agent: what the reviewer was looking at when they sent. */
export type ReviewRound = {
  /** Which round it is, from 1. */
  n: number;
  /** The send that started it. Asking for a commit or a push is a send too, but not a round. */
  send?: number;
  sentAt: string;
  /** A commit holding the working tree at the send. If the snapshot failed, undefined. */
  snapshot?: string;
  /** The diagram files as they were at the send, so an earlier round shows its own diagrams. */
  diagrams?: { path: string; source: string }[];
  /** When the agent went back to waiting for the next send. */
  doneAt?: string;
};

/** What a review keeps between launches. */
export type StoredReview = {
  threads: DiffCommentThread[];
  rounds: ReviewRound[];
  /** For each thread, a commit holding the code as it was when the thread was written. */
  threadSnapshots: Record<string, string>;
  /** How many sends there have been, so an agent's `--after` still counts after a relaunch. */
  sends?: number;
  /** Design conversations the reviewer hasn't settled. */
  looks?: Look[];
};

const EMPTY: StoredReview = { threads: [], rounds: [], threadSnapshots: {} };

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
        threadSnapshots:
          stored.threadSnapshots && typeof stored.threadSnapshots === 'object'
            ? stored.threadSnapshots
            : {},
        sends: typeof stored.sends === 'number' ? stored.sends : undefined,
        looks: Array.isArray(stored.looks) ? stored.looks : [],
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

  /**
   * Records the working tree and keeps it under refs/reins/, named by `label` (a send number or a
   * thread). If that fails, returns undefined.
   */
  snapshot(selectionKey: string, label: string | number): string | undefined {
    const commit = snapshotWorkingTree(this.repoPath);
    if (commit) keepSnapshot(this.repoPath, `${this.nameFor(selectionKey)}/${label}`, commit);
    return commit;
  }

  /** Records the working tree without keeping it, for comparing against now. */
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
  try {
    const dir = execFileSync('git', ['rev-parse', '--git-path', 'reins/reviews'], {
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
