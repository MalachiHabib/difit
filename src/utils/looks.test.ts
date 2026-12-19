import { describe, expect, it } from 'vitest';

import type { Look } from '../types/look.js';

import { buildComment, formatHeldSpots, formatQuestion, isOpenLook, isWaiting } from './looks.js';

const look: Look = {
  id: 'k1',
  file: 'src/cache.ts',
  start: 4,
  end: 9,
  name: 'read',
  messages: [
    { id: 'm1', from: 'reviewer', body: 'why a cache?', at: '' },
    { id: 'm2', from: 'agent', body: 'It saves a query.', at: '' },
    { id: 'm3', from: 'reviewer', body: 'drop it?', at: '', viewing: 'src/db.ts:1-3 query' },
  ],
};

describe('looks', () => {
  it('gives the agent the whole conversation first, then only what is new', () => {
    expect(formatQuestion(look, true)).toBe(
      [
        'Design question k1 on src/cache.ts:L4-L9 (read)',
        'Reviewer: why a cache?',
        'You: It saves a query.',
        'Reviewer (looking at src/db.ts:1-3 query): drop it?',
      ].join('\n'),
    );
    expect(formatQuestion(look, false)).not.toContain('why a cache?');
    expect(formatQuestion(look, false)).toContain('drop it?');
  });

  it('is open until it becomes a comment, and again when that comment is removed', () => {
    expect(isOpenLook(look, new Set())).toBe(true);
    expect(isOpenLook({ ...look, threadId: 't' }, new Set(['t']))).toBe(false);
    expect(isOpenLook({ ...look, threadId: 't' }, new Set())).toBe(true);
  });

  it('waits only while the reviewer asked last', () => {
    expect(isWaiting(look)).toBe(true);
    expect(isWaiting({ ...look, messages: look.messages.slice(0, 2) })).toBe(false);
  });

  it('builds a comment from the answer, the question it answers and a last note', () => {
    expect(buildComment(look, 'm2', ' keep the name ')).toBe(
      'Build this: why a cache?\n\nIt saves a query.\n\nkeep the name',
    );
  });

  it('names the code to leave alone, and says nothing when there is none', () => {
    expect(formatHeldSpots([look])).toContain('- src/cache.ts:L4-L9');
    expect(formatHeldSpots([])).toBe('');
  });
});
