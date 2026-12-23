import { describe, expect, it } from 'vitest';

import type { DiffFile, DiffLine } from '../../types/diff';

import { buildFileLineIndex, isOutdated } from './outdatedComments';

const buildFile = (lines: DiffLine[]): DiffFile => ({
  path: 'src/app.ts',
  status: 'modified',
  additions: 0,
  deletions: 0,
  chunks: [
    {
      header: '@@ -1,1 +1,1 @@',
      oldStart: 1,
      oldLines: 1,
      newStart: 1,
      newLines: lines.length,
      lines,
    },
  ],
});

const newLine = (lineNumber: number, content: string): DiffLine => ({
  type: 'add',
  content,
  newLineNumber: lineNumber,
});

const oldLine = (lineNumber: number, content: string): DiffLine => ({
  type: 'delete',
  content,
  oldLineNumber: lineNumber,
});

/** Whether `code`, written about lines `start` on, is outdated now those lines read as `lines`. */
const check = (code: string | undefined, lines: DiffLine[], side: 'old' | 'new' = 'new') => {
  const place = { file: 'src/app.ts', side, start: 10, end: 9 + (code ?? '').split('\n').length };
  return isOutdated(place, code, buildFileLineIndex(buildFile(lines)));
};

describe('isOutdated', () => {
  it('is outdated once a line it was written about reads differently', () => {
    expect(check('a', [newLine(10, 'a')])).toBe(false);
    expect(check('a', [newLine(10, 'b')])).toBe(true);
    expect(check('', [newLine(10, '')])).toBe(false);
    expect(check('', [newLine(10, 'b')])).toBe(true);
    expect(check('a\n', [newLine(10, 'a'), newLine(11, 'b')])).toBe(true);
  });

  it('judges by the lines the diff shows, or as outdated when the file has left it', () => {
    expect(check('a', [newLine(5, 'b')])).toBe(false);
    expect(check('a\nb', [newLine(10, 'a')])).toBe(false);
    expect(check('a\nb', [newLine(10, 'c')])).toBe(true);
    const place = { file: 'src/app.ts', side: 'new' as const, start: 1, end: 1 };
    expect(isOutdated(place, 'a', undefined)).toBe(true);
    expect(isOutdated(place, undefined, undefined)).toBe(false);
  });

  it('ignores trailing whitespace and line endings', () => {
    expect(check('a  \r\nb', [newLine(10, 'a'), newLine(11, 'b')])).toBe(false);
  });

  it('compares a comment on removed code with the old side', () => {
    expect(check('a', [oldLine(10, 'a'), newLine(10, 'b')], 'old')).toBe(false);
    expect(check('a', [oldLine(10, 'b'), newLine(10, 'a')], 'old')).toBe(true);
  });
});
