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
};

/** Where a comment's lines are now, and what changed near them since it was written. */
export type ThreadHistory = {
  /** The lines the comment points at in the code as it is now. */
  start: number;
  end: number;
  segments: ThreadSegment[];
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
  const newStart = Math.max(1, start + shiftStart);
  return { start: newStart, end: Math.max(newStart, end + shiftEnd) };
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
      });
    }
    range = followRange(hunks, range.start, range.end);
    at[from.round] = range;
  }
  return { ...range, segments, at };
}

/** The line range a thread was written against, or undefined for comments on the base side. */
export function threadRange(thread: DiffCommentThread) {
  if (thread.position.side === 'old') return undefined;
  const line = thread.position.line;
  return typeof line === 'number' ? { start: line, end: line } : line;
}
