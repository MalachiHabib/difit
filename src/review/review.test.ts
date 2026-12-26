import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseComments } from './commentInput.js';
import { Review } from './review.js';
import { ReviewStore } from './reviewStore.js';

describe('Review', () => {
  let repoPath: string;
  let review: Review;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repoPath, env, stdio: 'pipe' });
  const open = (key = 'key') =>
    new Review({
      store: new ReviewStore(repoPath),
      key,
      repoPath,
      isWorkingTree: true,
      readDiagrams: () => [],
      files: {
        isAttached: () => false,
        find: () => Promise.resolve(undefined),
        countLines: () => Promise.resolve(undefined),
      },
    });

  const say = (author: string, body: string, more: object = {}) =>
    review.add(
      parseComments({
        type: 'thread',
        filePath: 'a.ts',
        position: { side: 'new', line: 1 },
        author,
        body,
        ...more,
      }),
    ).ids[0] ?? '';
  const rounds = () =>
    review.contents.comments.map(({ messages }) => messages.map(({ round }) => round));

  beforeEach(() => {
    repoPath = mkdtempSync(join(tmpdir(), 'reins-review-'));
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repoPath, 'a.ts'), 'one\n');
    git('add', '-A');
    git('commit', '-qm', 'one');
    review = open();
  });
  afterEach(() => {
    rmSync(repoPath, { recursive: true, force: true });
  });

  it('hides files in this review only, and still does after a relaunch', () => {
    review.hide(['*.lock']);
    review.hide(['*.lock', 'gen/**']);
    expect(open().contents.hidden).toEqual(['*.lock', 'gen/**']);
    expect(open('another review').contents.hidden).toEqual([]);
  });

  it('puts what was written in the round it is sent in, and answers in the round they answer', () => {
    const threadId = say('User', 'Why?');
    expect(rounds()).toEqual([[undefined]]);

    review.send();
    say('Agent', 'Because.', { type: 'reply', threadId });
    say('User', 'OK', { type: 'reply', threadId });
    expect(rounds()).toEqual([[1, 1, undefined]]);

    review.send();
    expect(rounds()).toEqual([[1, 1, 2]]);
    expect(review.contents.rounds.map(({ n, send }) => [n, send])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it('keeps a copy of the code for each round and new comment', () => {
    say('User', 'Why?');
    review.send();
    const { comments, rounds: sent } = review.contents;
    expect(comments[0]?.snapshot).toMatch(/^[0-9a-f]{40}$/);
    expect(sent[0]?.snapshot).toMatch(/^[0-9a-f]{40}$/);
  });

  it('keeps a comment on a file outside the review, and says so', async () => {
    const comments = parseComments([
      { type: 'thread', filePath: 'no.ts', position: { side: 'new', line: 9 }, body: 'Hm' },
      { type: 'reply', threadId: 'gone', body: 'Yes' },
    ]);
    const { ids, warnings } = await review.addAndCheck(comments);
    expect(ids).toHaveLength(1);
    expect(warnings).toEqual([
      'no.ts:L9 is not in a file of this review. The comment is saved, but shows on no line.',
      'Skipped a reply to gone because there is no comment there.',
    ]);
  });

  it('is done with a round once the agent waits for the send after it', () => {
    review.send();
    review.agentIsWaiting();
    expect(review.contents.rounds[0]?.doneAt).toBeUndefined();
    review.agentIsWaiting(1);
    expect(review.contents.rounds[0]?.doneAt).toBeDefined();
  });

  it('acknowledges comments by id or place, or none if one is missing', () => {
    const id = say('User', 'Why?');
    expect(() => review.acknowledge(['a.ts:L1', 'nope'])).toThrow('No thread found for: nope');
    expect(review.acknowledge(['a.ts:L1'])).toEqual([id]);
    expect(review.contents.comments[0]?.messages.at(-1)).toMatchObject({
      author: 'Agent',
      body: '✓',
    });
  });

  it('comes back after a relaunch with its send count', () => {
    say('User', 'Why?');
    review.send();
    review.commit.askForMessage('');
    const before = review.contents;

    review = open();
    expect(review.contents).toEqual(before);
    expect(review.submissions().count).toBe(2);
  });

  it('counts each change, so a page knows to load again', () => {
    const before = review.version;
    const id = say('User', 'Why?');
    review.edit(id, id, 'How?');
    review.remove(id);
    expect(review.version).toBe(before + 3);
    expect(() => review.remove(id)).toThrow('No such comment');
  });

  it('moves to another diff with its comments only after an approved commit', () => {
    say('User', 'Why?');
    review.moveTo('other');
    expect(review.contents.comments).toEqual([]);
    review.moveTo('key');

    review.commit.askForMessage('');
    review.commit.propose('feat: x');
    review.commit.approve('feat: x');
    review.moveTo('after');
    expect(review.contents.comments).toHaveLength(1);
  });

  it('reads a review saved before messages named their round', () => {
    review.send();
    const folder = join(repoPath, '.git', 'reins', 'reviews');
    const message = (id: string, author: string, hour: number) => ({
      id,
      author,
      body: id,
      createdAt: `2026-01-01T0${hour}:00:00.000Z`,
    });
    const old = {
      threads: [
        {
          id: 'c',
          filePath: 'a.ts',
          position: { side: 'new', line: { start: 1, end: 2 } },
          codeSnapshot: { content: 'one' },
          messages: [message('q', 'User', 1), message('a', 'Agent', 3), message('d', 'User', 5)],
        },
        {
          id: 'g',
          filePath: 'general',
          position: { side: 'new', line: 1 },
          messages: [message('n', 'Agent', 1)],
        },
      ],
      rounds: [{ n: 1, send: 2, sentAt: '2026-01-01T02:00:00.000Z' }],
      threadSnapshots: { c: 'abc' },
      sends: 3,
    };
    writeFileSync(join(folder, readdirSync(folder)[0] ?? ''), JSON.stringify(old));

    review = open();
    expect(rounds()).toEqual([[1, 1, undefined], [0]]);
    expect(review.contents.comments).toMatchObject([
      { on: { file: 'a.ts', side: 'new', start: 1, end: 2 }, code: 'one', snapshot: 'abc' },
      { on: 'review' },
    ]);
    expect(review.submissions().count).toBe(3);
  });

  describe('design questions', () => {
    const spot = { file: 'a.ts', start: 1, end: 2 };
    const ask = (more: object = {}) => review.ask({ ...spot, body: 'why two?', ...more });

    it('go to the agent once each, without a round', () => {
      const { id } = ask();
      expect(review.submissions().questions).toBe(1);
      expect(review.takeQuestions().text).toContain('why two?');
      expect(review.takeQuestions().text).toBe('');
      expect(review.contents.rounds).toEqual([]);

      review.answer(id, 'Because.');
      ask({ id, body: 'and three?' });
      const next = review.takeQuestions().text;
      expect(next).toContain('and three?');
      expect(next).not.toContain('why two?');
    });

    it('reach the agent as data too, and hold their code in what a send hands over', () => {
      const { id } = ask();
      expect(review.takeQuestions().questions).toMatchObject([
        { ...spot, id, messages: [{ from: 'reviewer', body: 'why two?' }] },
      ]);
      expect(review.handoff()).toEqual({ threads: [], held: [{ ...spot, id }], commit: null });
    });

    it('hold their code back from a round until dropped', () => {
      const { id } = ask();
      review.send();
      expect(review.text()).toContain('- a.ts:L1-L2');
      review.drop(id);
      expect(review.text()).toBe('');
    });

    it('turn into a comment, come back if it is removed, and are gone once it is sent', () => {
      const { id } = ask();
      review.answer(id, 'Use a queue.');
      const answerId = review.contents.looks[0]?.messages[1]?.id ?? '';
      review.build(id, answerId, 'Keep it small.');
      const [comment] = review.contents.comments;
      expect(comment?.messages[0]?.body).toBe(
        'Build this: why two?\n\nUse a queue.\n\nKeep it small.',
      );
      expect(review.text()).not.toContain('Still being designed');

      review.remove(comment?.id ?? '');
      expect(review.text()).toContain('Still being designed');

      review.build(id, answerId, '');
      review.send();
      expect(review.contents.looks).toEqual([]);
    });

    it('go out again after a relaunch', () => {
      ask();
      review.takeQuestions();
      review = open();
      expect(review.takeQuestions().text).toContain('why two?');
    });

    it('need text and a place', () => {
      expect(() => ask({ body: '' })).toThrow('needs text');
      expect(() => ask({ file: '' })).toThrow('a place');
      expect(() => review.answer('nope', 'x')).toThrow('No design question nope');
    });
  });
});
