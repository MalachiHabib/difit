import { describe, it, expect } from 'vitest';

import { detectStdinSource, parseCommentJson, shouldReadStdin } from './utils';

describe('CLI Utils', () => {
  describe('stdin detection', () => {
    it('detects pipe from stdin stat', () => {
      expect(
        detectStdinSource({
          isFIFO: () => true,
          isFile: () => false,
          isSocket: () => false,
        }),
      ).toBe('pipe');
    });

    it('detects file from stdin stat', () => {
      expect(
        detectStdinSource({
          isFIFO: () => false,
          isFile: () => true,
          isSocket: () => false,
        }),
      ).toBe('file');
    });

    it('detects socket from stdin stat', () => {
      expect(
        detectStdinSource({
          isFIFO: () => false,
          isFile: () => false,
          isSocket: () => true,
        }),
      ).toBe('socket');
    });

    it('detects tty for character device stdin stat', () => {
      expect(
        detectStdinSource({
          isFIFO: () => false,
          isFile: () => false,
          isSocket: () => false,
        }),
      ).toBe('tty');
    });

    it('reads stdin when commitish is explicit stdin marker', () => {
      expect(
        shouldReadStdin({
          commitish: '-',
          hasPositionalArgs: true,
          stdinSource: 'tty',
        }),
      ).toBe(true);
    });

    it('does not read stdin when positional args are explicitly passed', () => {
      expect(
        shouldReadStdin({
          commitish: '.',
          hasPositionalArgs: true,
          stdinSource: 'pipe',
        }),
      ).toBe(false);
    });

    it('auto-detects stdin for pipe/file/socket only when no explicit git mode is selected', () => {
      expect(
        shouldReadStdin({
          commitish: 'HEAD',
          hasPositionalArgs: false,
          stdinSource: 'pipe',
        }),
      ).toBe(true);

      expect(
        shouldReadStdin({
          commitish: 'HEAD',
          hasPositionalArgs: false,
          stdinSource: 'file',
        }),
      ).toBe(true);

      expect(
        shouldReadStdin({
          commitish: 'HEAD',
          hasPositionalArgs: false,
          stdinSource: 'socket',
        }),
      ).toBe(true);
    });

    it('does not auto-read stdin for tty source', () => {
      expect(
        shouldReadStdin({
          commitish: 'HEAD',
          hasPositionalArgs: false,
          stdinSource: 'tty',
        }),
      ).toBe(false);
    });
  });

  it('reads one comment or a list from JSON', () => {
    expect(parseCommentJson('{"body":"a"}')).toEqual([{ body: 'a' }]);
    expect(parseCommentJson('[1,2]')).toEqual([1, 2]);
    expect(() => parseCommentJson('{')).toThrow('Invalid comment JSON');
  });
});
