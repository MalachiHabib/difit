import type { DiffResponse, DiffSelection, GeneratedStatusResponse } from '../types/diff.js';
import type { ReviewOptions } from '../types/reviews.js';
import { createDiffSelection } from '../utils/diffSelection.js';

import { GitDiffParser } from './git-diff.js';

const GENERATED_STATUS_CACHE_TTL_MS = 60_000;
const WORKING_TREE_TARGETS = new Set(['working', 'staged', '.']);

/** Whether a diff's target is the working tree rather than a commit. */
export const isWorkingTreeTarget = (target: string): boolean => WORKING_TREE_TARGETS.has(target);

/** The diff a review was opened on: what git says about it, kept until a file changes. */
export class ReviewedDiff {
  readonly selection: DiffSelection;
  readonly isStdin: boolean;
  // The parsed diff, with and without whitespace changes.
  private diffs = new Map<boolean, DiffResponse>();
  private readonly generated = new Map<
    string,
    { value: GeneratedStatusResponse; expiresAt: number }
  >();

  private constructor(
    readonly parser: GitDiffParser,
    /** The diff as it was at launch. */
    readonly initial: DiffResponse,
    private readonly options: ReviewOptions,
    selection: DiffSelection,
  ) {
    this.selection = selection;
    this.isStdin = Boolean(options.stdinDiff);
    this.diffs.set(false, initial);
  }

  /** Reads the diff a review is opened on. If its target doesn't exist, throws. */
  static async open(options: ReviewOptions, repoPath: string): Promise<ReviewedDiff> {
    const parser = new GitDiffParser(repoPath);
    const selection = options.selection ?? createDiffSelection('', '');
    if (options.stdinDiff) {
      const initial = parser.parseStdinDiff(options.stdinDiff);
      return new ReviewedDiff(parser, initial, options, selection);
    }
    if (!(await parser.validateCommit(selection.targetCommitish))) {
      throw new Error(`Invalid or non-existent commit: ${selection.targetCommitish}`);
    }
    const initial = await parser.parseDiff(selection, false, options.contextLines);
    return new ReviewedDiff(parser, initial, options, selection);
  }

  async load(ignoreWhitespace: boolean): Promise<DiffResponse> {
    if (this.isStdin) return this.initial;
    // A diff read before a file changed goes in the map from before it, which nobody reads again.
    const { diffs } = this;
    const cached = diffs.get(ignoreWhitespace);
    if (cached) return cached;
    const diff = await this.parser.parseDiff(
      this.selection,
      ignoreWhitespace,
      this.options.contextLines,
    );
    diffs.set(ignoreWhitespace, diff);
    this.generated.clear();
    return diff;
  }

  /** Forgets what was read, once a file has changed. */
  invalidate(): void {
    this.diffs = new Map();
    this.generated.clear();
  }

  /** Gets the commits a loaded diff resolved to, which name the review. */
  resolvedSelection(diff: DiffResponse): DiffSelection {
    const { selection } = this;
    return createDiffSelection(
      diff.baseCommitish ?? (this.isStdin ? 'stdin' : selection.baseCommitish),
      diff.targetCommitish ?? (this.isStdin ? 'stdin' : selection.targetCommitish),
      diff.requestedBaseMode ?? selection.baseMode,
    );
  }

  async generatedStatus(path: string, ref: string): Promise<GeneratedStatusResponse> {
    const key = `${ref}:${path}`;
    const now = Date.now();
    const cached = this.generated.get(key);
    if (cached && cached.expiresAt > now) return cached.value;
    const value = { path, ref, ...(await this.parser.getGeneratedStatus(path, ref)) };
    this.generated.set(key, { value, expiresAt: now + GENERATED_STATUS_CACHE_TTL_MS });
    return value;
  }

  /** The commit whose code is under review. For the working tree, undefined. */
  get ref(): string | undefined {
    const target = this.selection.targetCommitish;
    return isWorkingTreeTarget(target) ? undefined : target;
  }

  /** Reads a file as text: from the working tree, or the commit being reviewed. */
  async readFile(file: string): Promise<string> {
    return (await this.parser.getBlobContent(file, this.ref ?? 'working')).toString('utf8');
  }
}
