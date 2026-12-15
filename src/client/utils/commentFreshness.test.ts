import { describe, expect, it } from 'vitest';

import type { DiffCommentMessage } from '../../types/diff';

import { getNewMessageIds } from './commentFreshness';

const message = (
  id: string,
  author: string | undefined,
  createdAt: string,
): DiffCommentMessage => ({
  id,
  body: id,
  author,
  createdAt,
  updatedAt: createdAt,
});

describe('getNewMessageIds', () => {
  it('finds agent messages added after the last send', () => {
    const messages = [
      message('old-agent', 'Claude', '2026-12-15T01:00:00.000Z'),
      message('new-agent', undefined, '2026-12-15T01:06:00.000Z'),
      message('user-reply', 'User', '2026-12-15T01:07:00.000Z'),
      message('new-claude', 'Claude', '2026-12-15T01:08:00.000Z'),
    ];

    expect(getNewMessageIds(messages, '2026-12-15T01:05:00.000Z')).toEqual([
      'new-agent',
      'new-claude',
    ]);
  });

  it('marks nothing new before the reviewer has sent anything', () => {
    const messages = [message('agent', 'Claude', '2026-12-15T01:06:00.000Z')];

    expect(getNewMessageIds(messages, null)).toEqual([]);
    expect(getNewMessageIds(messages, undefined)).toEqual([]);
  });

  it('marks nothing new when the timestamps are unreadable', () => {
    const messages = [message('agent', 'Claude', 'not-a-date')];

    expect(getNewMessageIds(messages, '2026-12-15T01:05:00.000Z')).toEqual([]);
  });
});
