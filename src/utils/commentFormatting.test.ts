import { describe, it, expect } from 'vitest';

import type { CommentThread, DiffSide } from '../types/diff';

import { formatCommentThreadPrompt, formatCommentsOutput } from './commentFormatting';

function makeThread(
  file: string,
  line: CommentThread['line'],
  body: string,
  codeContent?: string,
  side?: DiffSide,
): CommentThread {
  const at = '2024-01-01T00:00:00Z';
  return {
    id: body,
    file,
    line,
    side,
    codeContent,
    createdAt: at,
    updatedAt: at,
    messages: [{ id: body, body, createdAt: at, updatedAt: at }],
  };
}

describe('commentFormatting', () => {
  describe('formatCommentThreadPrompt', () => {
    it('should format single line number correctly', () => {
      const result = formatCommentThreadPrompt(
        makeThread('src/components/Button.tsx', 42, 'Fix accessibility'),
      );
      expect(result).toBe('src/components/Button.tsx:L42\nFix accessibility');
    });

    it('should format line range correctly', () => {
      const result = formatCommentThreadPrompt(
        makeThread('src/utils/validation.ts', [100, 120], 'Extract validation logic'),
      );
      expect(result).toBe('src/utils/validation.ts:L100-L120\nExtract validation logic');
    });

    it('should handle multi-line comment body', () => {
      const body = 'This is a comment\nwith multiple lines\nof text';
      const result = formatCommentThreadPrompt(makeThread('src/index.ts', 10, body));
      expect(result).toBe('src/index.ts:L10\nThis is a comment\nwith multiple lines\nof text');
    });

    it('should handle file paths with special characters', () => {
      const result = formatCommentThreadPrompt(
        makeThread('src/components/@shared/Button.tsx', 15, 'Update styles'),
      );
      expect(result).toBe('src/components/@shared/Button.tsx:L15\nUpdate styles');
    });

    it('should handle empty string file path', () => {
      const result = formatCommentThreadPrompt(makeThread('', 10, 'Comment body'));
      expect(result).toBe('<unknown file>:L10\nComment body');
    });

    it('should mark only the old diff side', () => {
      const result = formatCommentThreadPrompt(
        makeThread('src/removed.ts', 10, 'Why?', undefined, 'old'),
      );
      expect(result).toBe('src/removed.ts:L10 (old)\nWhy?');
      expect(
        formatCommentThreadPrompt(makeThread('src/added.ts', 11, 'New line', undefined, 'new')),
      ).toBe('src/added.ts:L11\nNew line');
      expect(formatCommentThreadPrompt(makeThread('src/legacy.ts', 12, 'Legacy comment'))).toBe(
        'src/legacy.ts:L12\nLegacy comment',
      );
    });

    it('should format suggestion block with ORIGINAL/SUGGESTED structure', () => {
      const body = `\`\`\`suggestion
const newCode = 42;
\`\`\``;
      const result = formatCommentThreadPrompt(
        makeThread('src/file.ts', 10, body, 'const oldCode = 1;'),
      );
      expect(result).toContain('src/file.ts:L10');
      expect(result).toContain('ORIGINAL:');
      expect(result).toContain('const oldCode = 1;');
      expect(result).toContain('SUGGESTED:');
      expect(result).toContain('const newCode = 42;');
    });

    it('should format suggestion block with context text', () => {
      const body = `Please refactor this:\n\`\`\`suggestion
const better = true;
\`\`\``;
      const result = formatCommentThreadPrompt(
        makeThread('src/file.ts', 10, body, 'const old = false;'),
      );
      expect(result).toContain('Please refactor this:');
      expect(result).toContain('ORIGINAL:');
      expect(result).toContain('SUGGESTED:');
    });

    it('should format suggestion block without codeContent', () => {
      const body = `\`\`\`suggestion
const newCode = 42;
\`\`\``;
      const result = formatCommentThreadPrompt(makeThread('src/file.ts', 10, body));
      expect(result).toContain('src/file.ts:L10');
      expect(result).not.toContain('ORIGINAL:');
      expect(result).toContain('SUGGESTED:');
      expect(result).toContain('const newCode = 42;');
    });
  });

  describe('plan and general threads', () => {
    it('prints a plan thread as the page and block, then the quoted block text', () => {
      const result = formatCommentThreadPrompt({
        id: 'plan',
        file: 'plan:Module map',
        line: 3,
        side: 'new',
        createdAt: '2026-12-07T00:00:00Z',
        updatedAt: '2026-12-07T00:00:00Z',
        codeContent: 'Orders owns the cart.\nBilling reads it.',
        messages: [
          { id: 'm1', body: 'Why?', author: 'User', createdAt: '', updatedAt: '' },
          { id: 'm2', body: 'Because.', author: 'Claude', createdAt: '', updatedAt: '' },
        ],
      });

      expect(result).toBe(
        'plan:Module map:L3\n> Orders owns the cart.\n> Billing reads it.\nWhy?\nReply 1 (Claude)\nBecause.',
      );
    });

    it('prints a general thread under a General heading', () => {
      const result = formatCommentThreadPrompt({
        id: 'general',
        file: 'general',
        line: 1,
        side: 'new',
        createdAt: '2026-12-07T00:00:00Z',
        updatedAt: '2026-12-07T00:00:00Z',
        messages: [
          { id: 'm1', body: 'Split this PR.', author: 'User', createdAt: '', updatedAt: '' },
        ],
      });

      expect(result).toBe('General\nSplit this PR.');
    });
  });

  describe('formatCommentsOutput', () => {
    it('should format empty comments with header and footer', () => {
      const result = formatCommentsOutput([]);
      const lines = result.split('\n');
      expect(lines[0]).toBe('');
      expect(lines[1]).toBe('📝 Comments from review session:');
      expect(lines[2]).toBe('='.repeat(50));
      expect(lines[3]).toBe('');
      expect(lines[4]).toBe('='.repeat(50));
      expect(lines[5]).toBe('Total comments: 0');
    });

    it('should format single comment with header and footer', () => {
      const comments: CommentThread[] = [makeThread('src/App.tsx', 10, 'Fix this issue')];
      const result = formatCommentsOutput(comments);
      expect(result).toContain('📝 Comments from review session:');
      expect(result).toContain('src/App.tsx:L10\nFix this issue');
      expect(result).toContain('Total comments: 1');
      expect(result).toContain('='.repeat(50));
    });

    it('should format multiple comments with separators', () => {
      const comments: CommentThread[] = [
        makeThread('src/App.tsx', 10, 'First issue'),
        makeThread('src/utils/helper.ts', [20, 30], 'Second issue'),
        makeThread('src/components/Button.tsx', 42, 'Third issue'),
      ];
      const result = formatCommentsOutput(comments);

      expect(result).toContain('📝 Comments from review session:');
      expect(result).toContain('src/App.tsx:L10\nFirst issue');
      expect(result).toContain('=====');
      expect(result).toContain('src/utils/helper.ts:L20-L30\nSecond issue');
      expect(result).toContain('src/components/Button.tsx:L42\nThird issue');
      expect(result).toContain('Total comments: 3');
    });

    it('should handle comments with multi-line bodies', () => {
      const comments: CommentThread[] = [
        makeThread(
          'src/complex.ts',
          [100, 200],
          'This is a complex issue that\nspans multiple lines\nand needs attention',
        ),
      ];
      const result = formatCommentsOutput(comments);

      expect(result).toContain('src/complex.ts:L100-L200');
      expect(result).toContain(
        'This is a complex issue that\nspans multiple lines\nand needs attention',
      );
      expect(result).toContain('Total comments: 1');
    });
  });
});
