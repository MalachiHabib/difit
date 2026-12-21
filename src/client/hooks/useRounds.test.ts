import { describe, expect, it } from 'vitest';

import type { CommentThread } from '../../types/diff';

import { splitRounds } from './useRounds';

const at = (hour: number) => `2026-01-01T${String(hour).padStart(2, '0')}:00:00.000Z`;

/** A thread whose messages are [author, hour] pairs. */
const thread = (id: string, file: string, ...messages: [string, number][]): CommentThread => ({
  id,
  file,
  line: 1,
  createdAt: at(messages[0]?.[1] ?? 0),
  updatedAt: at(messages.at(-1)?.[1] ?? 0),
  messages: messages.map(([author, hour], index) => ({
    id: `${id}-${index}`,
    body: id,
    author,
    createdAt: at(hour),
    updatedAt: at(hour),
  })),
});

const rounds = [
  { n: 1, sentAt: at(2) },
  { n: 2, sentAt: at(6) },
];
const fromAgent = (threads: CommentThread[]) =>
  splitRounds(threads, rounds).contents.map((content) => content.fromAgent.map(({ id }) => id));

describe('splitRounds', () => {
  it('puts what the agent started in the round it came in, the whole change first', () => {
    expect(
      fromAgent([
        thread('line', 'a.ts', ['Agent', 3]),
        thread('note', 'general', ['Agent', 4]),
        thread('late', 'general', ['Agent', 7]),
      ]),
    ).toEqual([['note', 'line'], ['late']]);
  });

  it('puts what the agent started before the first send in round 1', () => {
    expect(fromAgent([thread('early', 'general', ['Agent', 1])])).toEqual([['early'], []]);
  });

  it('leaves it to the asks once you sent something on it in that round', () => {
    const answered = thread('early', 'general', ['Agent', 0], ['User', 1]);
    expect(fromAgent([answered])).toEqual([[], []]);
    expect(splitRounds([answered], rounds).contents[0]?.general[0]?.sent).toHaveLength(1);
  });

  it('never takes your own threads', () => {
    expect(fromAgent([thread('mine', 'general', ['User', 1], ['Agent', 3])])).toEqual([[], []]);
  });
});
