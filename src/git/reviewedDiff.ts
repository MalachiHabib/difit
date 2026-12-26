import type {
  DiffFile,
  DiffResponse,
  DiffSelection,
  DiffSide,
  GeneratedStatusResponse,
} from '../types/diff.js';
import type { ReviewOptions } from '../types/reviews.js';
import { createDiffSelection } from '../utils/diffSelection.js';

import { GitDiffParser } from './git-diff.js';

const GENERATED_STATUS_CACHE_TTL_MS = 60_000;
const WORKING_TREE_TARGETS = new Set(['working', 'staged', '.']);

export const isWorkingTreeTarget = (target: string): boolean => WORKING_TREE_TARGETS.has(target);

export class ReviewedDiff {
  readonly selection: DiffSelection;
  readonly isStdin: boolean;
  private diffs = new Map<boolean, DiffResponse>();
  private readonly generated = new Map<
    string,
    { value: GeneratedStatusResponse; expiresAt: number }
  >();

  private constructor(
    readonly parser: GitDiffParser,
    readonly initial: DiffResponse,
    private readonly options: ReviewOptions,
    selection: DiffSelection,
  ) {
    this.selection = selection;
    this.isStdin = Boolean(options.stdinDiff);
    this.diffs.set(false, initial);
  }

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
    const { diffs } = this;
    const cached = diffs.get(ignoreWhitespace);
    if (cached) return cached;
    const diff = await this.parse(ignoreWhitespace);
    diffs.set(ignoreWhitespace, diff);
    this.generated.clear();
    return diff;
  }

  async findFile(path: string): Promise<DiffFile | undefined> {
    const find = ({ files }: DiffResponse) =>
      files.find((file) => file.path === path) ?? files.find((file) => file.oldPath === path);
    return find(await this.load(false)) ?? (this.isStdin ? undefined : find(await this.parse()));
  }

  async countLines({ path, oldPath }: DiffFile, side: DiffSide): Promise<number | undefined> {
    const { baseCommitish, targetCommitish } = await this.load(false);
    const ref = side === 'old' ? baseCommitish : targetCommitish;
    if (this.isStdin || !ref) return undefined;
    const file = side === 'old' ? (oldPath ?? path) : path;
    return this.parser.getLineCount(file, ref).catch(() => undefined);
  }

  invalidate(): void {
    this.diffs = new Map();
    this.generated.clear();
  }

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

  private parse(ignoreWhitespace = false): Promise<DiffResponse> {
    return this.parser.parseDiff(this.selection, ignoreWhitespace, this.options.contextLines);
  }

  get ref(): string | undefined {
    const target = this.selection.targetCommitish;
    return isWorkingTreeTarget(target) ? undefined : target;
  }

  async readFile(file: string): Promise<string> {
    return (await this.parser.getBlobContent(file, this.ref ?? 'working')).toString('utf8');
  }
}
