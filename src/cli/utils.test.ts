import { describe, it, expect } from 'vitest';

import { detectStdinSource, parseCommentOptions, shouldReadStdin } from './utils';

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

  describe('parseCommentOptions', () => {
    it('parses a single comment import', () => {
      const result = parseCommentOptions([
        JSON.stringify({
          type: 'thread',
          filePath: 'src/example.ts',
          position: { side: 'new', line: 10 },
          body: 'Imported comment',
        }),
      ]);

      expect(result).toEqual([
        {
          type: 'thread',
          id: undefined,
          filePath: 'src/example.ts',
          position: { side: 'new', line: 10 },
          body: 'Imported comment',
          author: undefined,
          createdAt: undefined,
          updatedAt: undefined,
          codeSnapshot: undefined,
        },
      ]);
    });

    it('flattens array values from repeated options', () => {
      const result = parseCommentOptions([
        JSON.stringify([
          {
            type: 'thread',
            filePath: 'src/example.ts',
            position: { side: 'new', line: 10 },
            body: 'Imported comment',
          },
        ]),
        JSON.stringify({
          type: 'reply',
          filePath: 'src/example.ts',
          position: { side: 'new', line: 10 },
          body: 'Imported reply',
        }),
      ]);

      expect(result).toHaveLength(2);
      expect(result[0]?.type).toBe('thread');
      expect(result[1]?.type).toBe('reply');
    });

    it('throws for invalid json', () => {
      expect(() => parseCommentOptions(['{'])).toThrow('Invalid --comment JSON');
    });
  });
});
