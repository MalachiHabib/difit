import { describe, expect, it } from 'vitest';

import type { DiffFile } from '../types/diff.js';

import { parseComments } from './commentInput.js';
import { findPlaceWarnings, type ReviewedFiles } from './placeWarnings.js';

const file = (path: string, more: Partial<DiffFile> = {}): DiffFile => ({
  path,
  status: 'modified',
  additions: 1,
  deletions: 1,
  chunks: [{ header: '', oldStart: 5, oldLines: 3, newStart: 5, newLines: 4, lines: [] }],
  ...more,
});
const reviewed = [
  file('a.ts'),
  file('gone.ts', { status: 'deleted' }),
  file('added.ts', { status: 'added' }),
  file('new.ts', { status: 'renamed', oldPath: 'old.ts' }),
];
const files: ReviewedFiles = {
  isAttached: (path) => path === '/tmp/flow.c4',
  find: (path) =>
    Promise.resolve(reviewed.find((known) => known.path === path || known.oldPath === path)),
  countLines: (_, side) => Promise.resolve(side === 'old' ? 40 : 60),
};
const warningsFor = (filePath: string, side: 'old' | 'new', line: unknown, from = files) =>
  findPlaceWarnings(
    parseComments({ type: 'thread', filePath, position: { side, line }, body: 'x' }),
    from,
  );

describe('findPlaceWarnings', () => {
  it.each([
    ['the whole review', 'general', 'new', 1],
    ['a changed line', 'a.ts', 'new', 6],
    ['an unchanged line', 'a.ts', 'new', 60],
    ['an old line', 'a.ts', 'old', { start: 30, end: 40 }],
    ['a deleted file', 'gone.ts', 'old', 5],
    ['a renamed file', 'new.ts', 'old', 5],
    ['a plan page', 'plan:Rollout', 'new', 999],
    ['an attached diagram', '/tmp/flow.c4', 'new', 3],
  ] as const)('accepts %s', async (_, path, side, line) => {
    expect(await warningsFor(path, side, line)).toEqual([]);
  });

  it.each([
    ['nope.ts', 'new', 9, 'nope.ts:L9 is not in a file of this review'],
    ['old.ts', 'old', 9, 'old.ts:L9 is in a file this review renames to new.ts'],
    ['a.ts', 'new', 61, 'a.ts:L61 is past the end of the file, which has 60 lines'],
    [
      'a.ts',
      'old',
      { start: 39, end: 41 },
      'a.ts:L39-L41 is past the end of the file, which has 40 lines',
    ],
    ['gone.ts', 'new', 5, 'gone.ts:L5 is on the new side of a deleted file'],
    ['added.ts', 'old', 5, 'added.ts:L5 is on the old side of an added file'],
  ] as const)('warns about %s on the %s side', async (path, side, line, problem) => {
    const [warning] = await warningsFor(path, side, line);
    expect(warning).toContain(problem);
    expect(warning).toContain('The comment is saved, but shows on no line.');
  });

  it('checks only the file when its lines are not known', async () => {
    const unknown = { ...files, countLines: () => Promise.resolve(undefined) };
    expect(await warningsFor('a.ts', 'new', 999, unknown)).toEqual([]);
    expect(await warningsFor('nope.ts', 'new', 1, unknown)).toHaveLength(1);
  });
});
