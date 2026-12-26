import { describe, expect, it } from 'vitest';

import { EXAMPLE_COMMENTS, parseComments } from './commentInput';
import { addComments, editMessage, isNamed, placeOf, removeComment } from './comments';
import type { Comment } from './model';

const place = { filePath: 'a.ts', position: { side: 'new', line: 4 } };
const thread = (more: object = {}) => ({ type: 'thread', ...place, body: 'Why?', ...more });
const reply = (more: object = {}) => ({ type: 'reply', ...place, body: 'Because.', ...more });
const add = (existing: Comment[], json: unknown, round = 0) =>
  addComments(existing, parseComments(json), round);
const bodies = (comments: Comment[] | null) =>
  comments?.map(({ messages }) => messages.map(({ body }) => body));

describe('parseComments', () => {
  it('reads one comment or a list, on a line, a range or the whole review', () => {
    expect(parseComments(thread({ body: ' Why? ', codeSnapshot: { content: 'x' } }))).toEqual([
      expect.objectContaining({
        isReply: false,
        on: { file: 'a.ts', side: 'new', start: 4, end: 4 },
        body: 'Why?',
        code: 'x',
      }),
    ]);
    const range = { position: { side: 'old', line: { start: 2, end: 5 } } };
    expect(
      parseComments([thread(range), thread({ filePath: 'general' })]).map(({ on }) => on),
    ).toEqual([{ file: 'a.ts', side: 'old', start: 2, end: 5 }, 'review']);
  });

  it('accepts the examples the help shows', () => {
    expect(
      parseComments(EXAMPLE_COMMENTS).map(({ isReply, on }) => (isReply ? 'reply' : on)),
    ).toEqual([
      { file: 'src/app.ts', side: 'new', start: 42, end: 42 },
      { file: 'src/app.ts', side: 'old', start: 10, end: 14 },
      'review',
      'reply',
    ]);
  });

  it.each([
    ['type', { type: 'note' }],
    ['body', { body: ' ' }],
    ['filePath', { filePath: '' }],
    ['position', { position: undefined }],
    ['position.side', { position: { side: 'left', line: 1 } }],
    ['position.line', { position: { side: 'new', line: { start: 5, end: 2 } } }],
    ['createdAt', { createdAt: 'yesterday' }],
  ])('names the field when %s is wrong', (field, wrong) => {
    expect(() => parseComments(thread(wrong))).toThrow(`Invalid comment import field: ${field}`);
  });
});

describe('addComments', () => {
  it('leaves what the reviewer writes unsent, and puts an agent message in the latest round', () => {
    const { comments } = add([], [thread({ author: 'User' }), thread({ body: 'Risky' })], 2);
    expect(comments.map(({ messages }) => messages[0]?.round)).toEqual([undefined, 2]);
  });

  it('replies on the comment named, or else the one last spoken on at that place', () => {
    const { comments } = add(
      [],
      [
        thread({ id: 'late', createdAt: '2026-01-02T00:00:00Z' }),
        thread({ id: 'early', body: 'Hm', createdAt: '2026-01-01T00:00:00Z' }),
      ],
    );
    expect(add(comments, reply()).ids).toEqual(['late']);
    expect(add(comments, { type: 'reply', threadId: 'early', body: 'x' }).ids).toEqual(['early']);
  });

  it('does not say the same thing twice, so a relaunch can bring the same comments', () => {
    const said = add([], [thread(), reply()]).comments;
    const again = add(said, [thread(), reply()]);
    expect(again.comments).toBe(said);
    expect(again.ids).toEqual([said[0]?.id, said[0]?.id]);
  });

  it('warns about a reply with nothing to answer', () => {
    const { comments, warnings } = add([], reply());
    expect(comments).toEqual([]);
    expect(warnings).toEqual(['Skipped a reply to a.ts:L4 because there is no comment there.']);
  });
});

describe('changing comments', () => {
  const { comments } = add([], [thread({ id: 'c' }), reply({ id: 'r' })]);

  it('rewords a message, and marks one that already went out', () => {
    const edited = editMessage(comments, 'c', 'r', 'Never mind');
    expect(bodies(edited)).toEqual([['Why?', 'Never mind']]);
    expect(edited?.[0]?.messages[1]?.isEdited).toBe(true);
    expect(editMessage(comments, 'c', 'nope', 'x')).toBeNull();
  });

  it('removes a message, or the whole comment with its first one', () => {
    expect(bodies(removeComment(comments, 'c', 'r'))).toEqual([['Why?']]);
    expect(removeComment(comments, 'c', 'c')).toEqual([]);
    expect(removeComment(comments, 'c')).toEqual([]);
    expect(removeComment(comments, 'c', 'nope')).toBeNull();
    expect(removeComment(comments, 'nope')).toBeNull();
  });

  it('names a comment by its id, or its file and last line', () => {
    const on = { file: 'a.ts', side: 'new' as const, start: 4, end: 9 };
    const comment = { id: 'c', on, messages: [] };
    expect(placeOf(comment)).toBe('a.ts:L4-L9');
    expect(['c', 'a.ts:L9', 'a.ts:L4'].map((name) => isNamed(comment, name))).toEqual([
      true,
      true,
      false,
    ]);
    expect(isNamed({ ...comment, on: 'review' }, 'general:L1')).toBe(true);
  });
});
