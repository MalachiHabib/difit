import { type GitDiffParser, splitGitPatch } from '../git/git-diff.js';
import { changedLines, patchBetween } from '../git/snapshot.js';

import { type ReviewContents, ReviewError, type Round } from './model.js';
import type { ReviewStore } from './reviewStore.js';
import {
  buildThreadHistory,
  hunksHolding,
  parseHunks,
  type ThreadHistory,
} from './threadHistory.js';

type Options = {
  read: () => ReviewContents;
  store: ReviewStore | undefined;
  repoPath: string;
  parser: GitDiffParser;
};

export class RoundChanges {
  private readonly patches = new Map<string, string>();

  constructor(private readonly options: Options) {}

  histories() {
    const now = this.options.store?.snapshotNow();
    if (!now) return {};
    return Object.fromEntries(
      this.historiesUntil(now).map(({ id, file, history }) => {
        const segments = history.segments.map((segment) => {
          const withContext = this.patch(segment.from, segment.to, now, [file], 3);
          const near = hunksHolding(withContext, parseHunks(segment.patch), file);
          return { ...segment, chunks: this.chunksOf(near) };
        });
        return [id, { ...history, segments }];
      }),
    );
  }

  unexplained(n: number) {
    const { from, to } = this.stretch(n);
    const now = this.now();
    const explained = new Set(
      this.historiesUntil(now).flatMap(({ file, history }) =>
        history.segments
          .filter((segment) => segment.round === n)
          .flatMap((segment) => parseHunks(segment.patch))
          .map((hunk) => `${file}:${hunk.oldStart}`),
      ),
    );
    return splitGitPatch(this.patch(from, to, now, [], 0)).flatMap((patch) => {
      const path = this.options.parser.parseStdinDiff(patch).files[0]?.path;
      if (!path) return [];
      const hunks = parseHunks(patch).filter((hunk) => !explained.has(`${path}:${hunk.oldStart}`));
      if (hunks.length === 0) return [];
      const chunks = this.chunksOf(hunksHolding(this.patch(from, to, now, [path], 3), hunks, path));
      const changes = hunks.map((hunk) => hunk.text).join('\n');
      return chunks.length > 0 ? [{ path, chunks, patch: changes }] : [];
    });
  }

  since(n: number) {
    return changedLines(this.filesBetween(this.stretch(n).from, this.now()));
  }

  diff(n: number) {
    const { from, to } = this.stretch(n);
    return this.filesBetween(from, to);
  }

  private filesBetween(from: string, to: string) {
    const patch = patchBetween(this.options.repoPath, from, to);
    return patch ? this.options.parser.parseStdinDiff(patch).files : [];
  }

  private now(): string {
    const now = this.options.store?.snapshotNow();
    if (!now) throw new ReviewError('missing', 'Could not read the working tree');
    return now;
  }

  private stretch(n: number): { from: string; to: string } {
    const { rounds } = this.options.read();
    const snapshotOf = (wanted: number) => rounds.find((round) => round.n === wanted)?.snapshot;
    const from = snapshotOf(n);
    if (!from) throw new ReviewError('missing', `No snapshot for send ${n}`);
    return { from, to: snapshotOf(n + 1) ?? this.now() };
  }

  private historiesUntil(now: string): { id: string; file: string; history: ThreadHistory }[] {
    const { comments, rounds } = this.options.read();
    return comments.flatMap(({ id, on, snapshot, messages }) => {
      if (on === 'review' || on.side === 'old' || !snapshot) return [];
      const { file } = on;
      const writtenAt = messages[0]?.at ?? '';
      const stops = [
        { round: 0, commit: snapshot },
        ...rounds
          .filter((round): round is Round & { snapshot: string } =>
            Boolean(round.snapshot && round.sentAt >= writtenAt),
          )
          .map((round) => ({ round: round.n, commit: round.snapshot })),
        { round: -1, commit: now },
      ];
      const history = buildThreadHistory(on.start, on.end, stops, (from, to) =>
        this.patch(from, to, now, [file], 0),
      );
      return [{ id, file, history }];
    });
  }

  private patch(from: string, to: string, now: string, paths: string[], context: number): string {
    const key = `${from}:${to}:${context}:${paths.join('\0')}`;
    const known = this.patches.get(key);
    if (known !== undefined) return known;
    const patch = patchBetween(this.options.repoPath, from, to, paths, context);
    if (to !== now) this.patches.set(key, patch);
    return patch;
  }

  private chunksOf(patch: string) {
    return patch ? (this.options.parser.parseStdinDiff(patch).files[0]?.chunks ?? []) : [];
  }
}
