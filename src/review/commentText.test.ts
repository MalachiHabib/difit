import { describe, expect, it } from 'vitest';

import { formatComment, formatCommentsOutput } from './commentText';
import type { Comment } from './model';

const comment = (more: Partial<Comment>, ...bodies: string[]): Comment => ({
  id: 'c',
  on: { file: 'a.ts', side: 'new', start: 4, end: 4 },
  messages: bodies.map((body, index) => ({
    id: String(index),
    body,
    author: index === 0 ? 'User' : 'Claude',
    at: '',
  })),
  ...more,
});
const on = { file: 'a.ts', side: 'old' as const, start: 4, end: 9 };

describe('formatComment', () => {
  it('writes the place, what was said and each reply', () => {
    expect(formatComment(comment({}, 'Why?\nReally.', 'Because.'))).toBe(
      'a.ts:L4\nWhy?\nReally.\nReply 1 (Claude)\nBecause.',
    );
    expect(formatComment(comment({ on }, 'Why?'))).toBe('a.ts:L4-L9 (old)\nWhy?');
    expect(formatComment(comment({ on: 'review' }, 'Split this.'))).toBe('General\nSplit this.');
  });

  it('quotes the block a plan comment is on', () => {
    const plan = { on: { ...on, file: 'plan:Map', side: 'new' as const }, code: 'One.\nTwo.' };
    expect(formatComment(comment(plan, 'Why?'))).toBe('plan:Map:L4-L9\n> One.\n> Two.\nWhy?');
  });

  it('writes a suggestion as the original and the new code', () => {
    const body = 'Simpler:\n```suggestion\nnew()\n```\nOK?';
    expect(formatComment(comment({ code: 'old()' }, body))).toBe(
      'a.ts:L4\nSimpler:\nORIGINAL:\n```\nold()\n```\nSUGGESTED:\n```\nnew()\n```\nOK?',
    );
    expect(formatComment(comment({}, body))).not.toContain('ORIGINAL');
  });
});

it('puts every comment in one block with a count', () => {
  const text = formatCommentsOutput([comment({}, 'One'), comment({}, 'Two')]);
  expect(text).toContain('a.ts:L4\nOne\n=====\na.ts:L4\nTwo\n');
  expect(text).toContain('Total comments: 2');
});
