import { describe, expect, it } from 'vitest';

import type { DiffChunk, DiffFile, DiffLine, DiffResponse } from '../../types/diff';

import { filterNoise, isImportOnlyHunk, matchesAnyPattern } from './noiseFilter';

const chunk = (...lines: [DiffLine['type'], string][]): DiffChunk => ({
  header: '@@',
  oldStart: 1,
  oldLines: 1,
  newStart: 1,
  newLines: 1,
  lines: lines.map(([type, content]) => ({ type, content })),
});

const file = (path: string, ...chunks: DiffChunk[]): DiffFile => ({
  path,
  status: 'modified',
  additions: 1,
  deletions: 1,
  chunks,
});

const diff = (...files: DiffFile[]): DiffResponse => ({
  commit: 'abc',
  files,
  repositoryId: 'repo',
});

const importHunk = chunk(['delete', 'import a.B;'], ['add', 'import c.B;'], ['normal', '']);
const codeHunk = chunk(['add', '  return value;']);

describe('isImportOnlyHunk', () => {
  it('spots Java, TypeScript and multi-line imports', () => {
    expect(isImportOnlyHunk(importHunk)).toBe(true);
    expect(isImportOnlyHunk(chunk(['add', "import { a } from './a';"]))).toBe(true);
    expect(isImportOnlyHunk(chunk(['add', '  Foo,'], ['add', "} from './foo';"]))).toBe(true);
    expect(isImportOnlyHunk(chunk(['add', 'package au.edu.satac;']))).toBe(true);
  });

  it('keeps hunks with real code or only blank lines', () => {
    expect(isImportOnlyHunk(chunk(['add', 'import a.B;'], ['add', 'return;']))).toBe(false);
    expect(isImportOnlyHunk(chunk(['add', '  return']))).toBe(false);
    expect(isImportOnlyHunk(chunk(['add', '']))).toBe(false);
  });

  it('keeps a new enum constant, which looks like an imported name', () => {
    expect(isImportOnlyHunk(chunk(['normal', 'enum Status {'], ['add', '  ARCHIVED,']))).toBe(
      false,
    );
    expect(isImportOnlyHunk(chunk(['normal', 'import {'], ['add', '  Bar,']))).toBe(true);
  });
});

describe('matchesAnyPattern', () => {
  it('matches a bare name in any folder', () => {
    expect(matchesAnyPattern('a/b/package-info.java', ['package-info.java'])).toBe(true);
    expect(matchesAnyPattern('x.spec.ts', ['*.spec.ts'])).toBe(true);
  });

  it('anchors patterns with a slash to the repo root', () => {
    expect(matchesAnyPattern('src/a/b.ts', ['src/**/*.ts'])).toBe(true);
    expect(matchesAnyPattern('lib/src/a.ts', ['src/**/*.ts'])).toBe(false);
  });
});

describe('filterNoise', () => {
  it('returns the diff untouched when nothing is hidden', () => {
    const input = diff(file('a.ts', importHunk));
    expect(filterNoise(input, { hideImports: false, hiddenPaths: {} }).diff).toBe(input);
  });

  it('hides matching files and import-only hunks, and counts them', () => {
    const result = filterNoise(
      diff(
        file('pnpm-lock.yaml', codeHunk),
        file('A.java', importHunk, codeHunk),
        file('B.java', importHunk),
      ),
      { hideImports: true, hiddenPaths: { repo: ['pnpm-lock.yaml'] } },
    );
    expect(result.diff?.files.map((f) => [f.path, f.chunks.length])).toEqual([['A.java', 1]]);
    expect(result.hiddenFiles).toBe(2);
    expect(result.hiddenHunks).toBe(1);
  });
});
