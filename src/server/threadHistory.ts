import type { DiffCommentThread } from '../types/diff.js';

/** One hunk of a unified patch, with its line ranges on both sides. */
export type Hunk = {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  /** The hunk as patch text, header included. */
  text: string;
};

/** What changed near a comment in one stretch of the review. */
type ThreadSegment = {
  /** The send this stretch followed, or 0 for the time between writing the comment and sending it. */
  round: number;
  added: number;
  removed: number;
  /** The hunks near the comment, as patch text. */
  patch: string;
  /** The saved copies of the code this stretch runs between. */
  from: string;
  to: string;
};

/** Where a comment's lines are now, and what changed near them since it was written. */
export type ThreadHistory = {
  /** The lines the comment points at in the code as it is now. */
  start: number;
  end: number;
  segments: ThreadSegment[];
  /** The round whose changes removed every line the comment was on, if any. */
  removedIn?: number;
  /** Where the comment's lines were when each round closed, by round (0 for before the first send). */
  at: Record<number, { start: number; end: number }>;
};

/** A saved copy of the code the history is measured between. */
export type Stop = { round: number; commit: string };

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** Reads the hunks of a one-file unified patch. */
export function parseHunks(patch: string): Hunk[] {
  const hunks: Hunk[] = [];
  let current: Hunk | undefined;
  let lines: string[] = [];
  const close = () => {
    if (current) hunks.push({ ...current, text: lines.join('\n') });
    current = undefined;
    lines = [];
  };
  for (const line of patch.split('\n')) {
    const match = HUNK.exec(line);
    if (match) {
      close();
      current = {
        oldStart: Number(match[1]),
        oldCount: match[2] === undefined ? 1 : Number(match[2]),
        newStart: Number(match[3]),
        newCount: match[4] === undefined ? 1 : Number(match[4]),
        text: '',
      };
      lines = [line];
      continue;
    }
    if (current && /^[ +\-\\]/.test(line)) lines.push(line);
  }
  close();
  return hunks;
}

/** The old-side lines a hunk covers. An insertion covers the line it comes after. */
function oldRange(hunk: Hunk): { start: number; end: number } {
  if (hunk.oldCount === 0) return { start: hunk.oldStart, end: hunk.oldStart };
  return { start: hunk.oldStart, end: hunk.oldStart + hunk.oldCount - 1 };
}

/**
 * Follows a line range through a patch: lines added or removed above it move it, and changes
 * inside it stretch or shrink it. Returns the range on the new side.
 */
export function followRange(hunks: Hunk[], start: number, end: number) {
  let shiftStart = 0;
  let shiftEnd = 0;
  for (const hunk of hunks) {
    const delta = hunk.newCount - hunk.oldCount;
    const range = oldRange(hunk);
    if (range.end < start) shiftStart += delta;
    if (range.start <= end) shiftEnd += delta;
  }
  // A change that starts above the range and runs into it (or removes its first line) moves the
  // range's start to where that change now begins, not by its size.
  const into = hunks.find((hunk) => {
    const range = oldRange(hunk);
    return (
      hunk.oldCount > 0 &&
      (range.start < start || hunk.newCount === 0) &&
      range.start <= start &&
      range.end >= start
    );
  });
  const newStart = Math.max(1, into ? into.newStart : start + shiftStart);
  return { start: newStart, end: Math.max(newStart, end + shiftEnd) };
}

/**
 * Tells whether a patch removed every line of a range without putting anything in their place.
 * The comment then points at code that no longer exists.
 */
export function removesRange(hunks: Hunk[], start: number, end: number): boolean {
  let covered = 0;
  for (let line = start; line <= end; line += 1) {
    const hunk = hunks.find((h) => {
      const range = oldRange(h);
      return h.oldCount > 0 && line >= range.start && line <= range.end;
    });
    if (!hunk || hunk.newCount > 0) return false;
    covered += 1;
  }
  return covered > 0;
}

/** Picks the hunks that come within `slack` lines of an old-side range. */
export function hunksNear(hunks: Hunk[], start: number, end: number, slack = 3): Hunk[] {
  return hunks.filter((hunk) => {
    const range = oldRange(hunk);
    return range.end >= start - slack && range.start <= end + slack;
  });
}

function countChanges(hunks: Hunk[]) {
  let added = 0;
  let removed = 0;
  for (const hunk of hunks) {
    for (const line of hunk.text.split('\n').slice(1)) {
      if (line.startsWith('+')) added += 1;
      else if (line.startsWith('-')) removed += 1;
    }
  }
  return { added, removed };
}

/**
 * Works out a comment's history from saved copies of the code: where its lines went and what
 * changed near them between each pair of stops. Nothing here comes from the agent.
 */
export function buildThreadHistory(
  start: number,
  end: number,
  stops: Stop[],
  patchFor: (from: string, to: string) => string,
): ThreadHistory {
  let range = { start, end };
  const segments: ThreadSegment[] = [];
  const at: ThreadHistory['at'] = {};
  let removedIn: number | undefined;
  for (let index = 0; index + 1 < stops.length; index += 1) {
    const from = stops[index];
    const to = stops[index + 1];
    if (!from || !to) continue;
    if (from.commit === to.commit) {
      at[from.round] = range;
      continue;
    }
    const hunks = parseHunks(patchFor(from.commit, to.commit));
    const near = hunksNear(hunks, range.start, range.end);
    if (near.length > 0) {
      segments.push({
        round: from.round,
        ...countChanges(near),
        patch: near.map((hunk) => hunk.text).join('\n'),
        from: from.commit,
        to: to.commit,
      });
    }
    if (removedIn === undefined && removesRange(hunks, range.start, range.end)) {
      removedIn = from.round;
    }
    range = followRange(hunks, range.start, range.end);
    at[from.round] = range;
  }
  return { ...range, segments, at, ...(removedIn === undefined ? {} : { removedIn }) };
}

/** The line range a thread was written against, or undefined for comments on the base side. */
export function threadRange(thread: DiffCommentThread) {
  if (thread.position.side === 'old') return undefined;
  const line = thread.position.line;
  return typeof line === 'number' ? { start: line, end: line } : line;
}

/**
 * Picks, from a patch with context, the hunks that hold any of the given changes, and gives them
 * back as patch text for one file, ready to parse.
 */
export function hunksHolding(contextPatch: string, changes: Hunk[], path: string): string {
  const picked = parseHunks(contextPatch).filter((hunk) => {
    const range = oldRange(hunk);
    return changes.some((change) => {
      const inner = oldRange(change);
      return inner.end >= range.start && inner.start <= range.end;
    });
  });
  if (picked.length === 0) return '';
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    ...picked.map((hunk) => hunk.text),
  ].join('\n');
}

/** Splits a many-file unified patch into one patch per file. */
export function splitPatchByFile(patch: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const part of patch.split(/^(?=diff --git )/m)) {
    const path = /^\+\+\+ b\/(.+)$/m.exec(part)?.[1] ?? /^--- a\/(.+)$/m.exec(part)?.[1];
    if (path) files.set(path, part);
  }
  return files;
}
