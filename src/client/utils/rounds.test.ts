import { splitRounds } from '../utils/rounds';
import type { CommentThread } from '../types';
import { describe, expect, it } from 'vitest';

/** A thread whose messages are [author, round] pairs. */
const thread = (id: string, file: string, ...messages: [string, number?][]): CommentThread => ({
  id,
  file,
  line: 1,
  messages: messages.map(([author, round], index) => ({
    id: `${id}-${index}`,
    body: id,
    author,
    at: '',
    round,
  })),
});

const rounds = [1, 2].map((n) => ({ n, send: n, sentAt: '' }));
const fromAgent = (threads: CommentThread[]) =>
  splitRounds(threads, rounds).contents.map((content) => content.fromAgent.map(({ id }) => id));

describe('splitRounds', () => {
  it('puts what the agent started in the round it came in, the whole change first', () => {
    expect(
      fromAgent([
        thread('line', 'a.ts', ['Agent', 1]),
        thread('note', 'general', ['Agent', 1]),
        thread('late', 'general', ['Agent', 2]),
      ]),
    ).toEqual([['note', 'line'], ['late']]);
  });

  it('puts what the agent started before the first send in round 1', () => {
    expect(fromAgent([thread('early', 'general', ['Agent', 0])])).toEqual([['early'], []]);
  });

  it('leaves it to the asks once you sent something on it in that round', () => {
    const answered = thread('early', 'general', ['Agent', 0], ['User', 1]);
    expect(fromAgent([answered])).toEqual([[], []]);
    expect(splitRounds([answered], rounds).contents[0]?.general[0]?.sent).toHaveLength(1);
  });

  it('never takes your own threads', () => {
    expect(fromAgent([thread('mine', 'general', ['User', 1], ['Agent', 1])])).toEqual([[], []]);
  });

  it('keeps what has not gone out as drafts', () => {
    const { contents, drafts } = splitRounds([thread('t', 'a.ts', ['User', 1], ['User'])], rounds);
    expect(contents[0]?.threads[0]?.sent).toHaveLength(1);
    expect(drafts[0]?.sent).toHaveLength(1);
  });
});
