import { describe, expect, it } from 'vitest';

import {
  buildWholeFileChunk,
  looksBinary,
  splitFileLines,
  wholeFileFromText,
  wholeFileUnavailableReason,
} from './fileView';

describe('splitFileLines', () => {
  it('drops the empty line after a final newline', () => {
    expect(splitFileLines('a\nb\n')).toEqual(['a', 'b']);
  });

  it('keeps the last line when there is no final newline', () => {
    expect(splitFileLines('a\nb')).toEqual(['a', 'b']);
  });

  it('keeps blank lines inside the file', () => {
    expect(splitFileLines('a\n\nb\n')).toEqual(['a', '', 'b']);
  });

  it('gives no lines for an empty file', () => {
    expect(splitFileLines('')).toEqual([]);
  });
});

describe('buildWholeFileChunk', () => {
  it('numbers every line on the new side only, as unchanged lines', () => {
    const chunk = buildWholeFileChunk(['one', 'two', 'three']);
    expect(chunk.lines).toEqual([
      { type: 'normal', content: 'one', newLineNumber: 1 },
      { type: 'normal', content: 'two', newLineNumber: 2 },
      { type: 'normal', content: 'three', newLineNumber: 3 },
    ]);
    expect(chunk.newStart).toBe(1);
    expect(chunk.newLines).toBe(3);
  });

  it('has nothing hidden around it, so no expand buttons show', () => {
    const chunk = buildWholeFileChunk(['x']);
    expect(chunk.hiddenLinesBefore).toBe(0);
    expect(chunk.hiddenLinesAfter).toBe(0);
  });
});

describe('looksBinary', () => {
  it('spots a NUL byte', () => {
    expect(looksBinary('PNG\u0000\u0001')).toBe(true);
    expect(looksBinary('plain text\n')).toBe(false);
  });
});

describe('wholeFileFromText', () => {
  it('builds the chunk from text', () => {
    const result = wholeFileFromText('# Title\n\nBody\n');
    expect(result.status).toBe('ready');
    if (result.status === 'ready') {
      expect(result.chunk.lines.map((line) => line.newLineNumber)).toEqual([1, 2, 3]);
    }
  });

  it('refuses binary content', () => {
    expect(wholeFileFromText('\u0000\u0000')).toEqual({
      status: 'unavailable',
      reason: 'This is a binary file.',
    });
  });
});

describe('wholeFileUnavailableReason', () => {
  const file = { path: 'docs/a.md', status: 'modified' as const };

  it('allows a changed text file from a git revision or the working tree', () => {
    expect(wholeFileUnavailableReason(file, 'HEAD')).toBeUndefined();
    expect(wholeFileUnavailableReason(file, 'working')).toBeUndefined();
    expect(wholeFileUnavailableReason({ ...file, status: 'added' }, 'HEAD')).toBeUndefined();
  });

  it('refuses a piped diff, a deleted file and an image', () => {
    expect(wholeFileUnavailableReason(file, 'stdin')).toMatch(/piped diff/);
    expect(wholeFileUnavailableReason(file, undefined)).toMatch(/piped diff/);
    expect(wholeFileUnavailableReason({ ...file, status: 'deleted' }, 'HEAD')).toMatch(/deleted/);
    expect(wholeFileUnavailableReason({ path: 'a.png', status: 'modified' }, 'HEAD')).toMatch(
      /Images/,
    );
  });
});
