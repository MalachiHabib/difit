import { describe, expect, it } from 'vitest';

import {
  buildThreadHistory,
  followRange,
  hunksNear,
  parseHunks,
  removesRange,
} from './threadHistory';

// Two lines added above line 10, and line 20 replaced by three lines.
const PATCH = [
  'diff --git a/a.ts b/a.ts',
  '--- a/a.ts',
  '+++ b/a.ts',
  '@@ -4,0 +5,2 @@',
  '+one',
  '+two',
  '@@ -20 +22,3 @@',
  '-old',
  '+new1',
  '+new2',
  '+new3',
].join('\n');

describe('parseHunks', () => {
  it('reads both sides of each hunk', () => {
    const hunks = parseHunks(PATCH);
    expect(
      hunks.map(({ oldStart, oldCount, newStart, newCount }) => [
        oldStart,
        oldCount,
        newStart,
        newCount,
      ]),
    ).toEqual([
      [4, 0, 5, 2],
      [20, 1, 22, 3],
    ]);
    expect(hunks[1]?.text.split('\n')).toHaveLength(5);
  });
});

describe('followRange', () => {
  const hunks = parseHunks(PATCH);

  it('moves a range down by the lines added above it', () => {
    expect(followRange(hunks, 10, 12)).toEqual({ start: 12, end: 14 });
  });

  it('stretches a range by the lines changed inside it', () => {
    expect(followRange(hunks, 18, 21)).toEqual({ start: 20, end: 25 });
  });

  it('leaves a range above every change where it is', () => {
    expect(followRange(hunks, 1, 2)).toEqual({ start: 1, end: 2 });
  });
});

describe('hunksNear', () => {
  const hunks = parseHunks(PATCH);

  it('picks hunks within three lines of the range', () => {
    expect(hunksNear(hunks, 7, 7).map((hunk) => hunk.oldStart)).toEqual([4]);
    expect(hunksNear(hunks, 10, 15)).toEqual([]);
    expect(hunksNear(hunks, 20, 20).map((hunk) => hunk.oldStart)).toEqual([20]);
  });
});

describe('buildThreadHistory', () => {
  it('follows the comment through each stretch and keeps what changed near it', () => {
    const patches: Record<string, string> = {
      'a:b': PATCH,
      'b:c': ['@@ -22 +22 @@', '-new1', '+newer'].join('\n'),
    };
    const history = buildThreadHistory(
      20,
      20,
      [
        { round: 0, commit: 'a' },
        { round: 1, commit: 'b' },
        { round: -1, commit: 'c' },
      ],
      (from, to) => patches[`${from}:${to}`] ?? '',
    );
    expect(history.at).toEqual({ 0: { start: 22, end: 24 }, 1: { start: 22, end: 24 } });
    expect(history.start).toBe(22);
    expect(history.end).toBe(24);
    expect(history.segments.map(({ round, added, removed }) => [round, added, removed])).toEqual([
      [0, 3, 1],
      [1, 1, 1],
    ]);
  });
});

describe('removed lines', () => {
  // Lines 5 and 6 deleted outright.
  const hunks = parseHunks(['@@ -5,2 +4,0 @@', '-', '-export function close() {}'].join('\n'));

  it('knows a range was deleted with nothing in its place', () => {
    expect(removesRange(hunks, 6, 6)).toBe(true);
    expect(removesRange(hunks, 5, 6)).toBe(true);
    expect(removesRange(hunks, 4, 6)).toBe(false);
  });

  it('puts a deleted range on the line the deletion now follows', () => {
    expect(followRange(hunks, 6, 6)).toEqual({ start: 4, end: 4 });
    expect(followRange(hunks, 5, 5)).toEqual({ start: 4, end: 4 });
  });

  it('records the round that removed the lines', () => {
    const history = buildThreadHistory(
      6,
      6,
      [
        { round: 0, commit: 'a' },
        { round: 2, commit: 'b' },
        { round: -1, commit: 'c' },
      ],
      (from) =>
        from === 'a' ? '' : ['@@ -5,2 +4,0 @@', '-', '-export function close() {}'].join('\n'),
    );
    expect(history.removedIn).toBe(2);
    expect(history.start).toBe(4);
  });

  it('does not call a replaced line removed', () => {
    const replaced = parseHunks(['@@ -6 +6 @@', '-old', '+new'].join('\n'));
    expect(removesRange(replaced, 6, 6)).toBe(false);
  });
});
