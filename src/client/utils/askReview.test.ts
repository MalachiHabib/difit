import { describe, expect, it } from 'vitest';

import type { CommentThread, DiffChunk, DiffLine } from '../../types/diff';
import { GENERAL_THREAD_PATH } from '../../utils/commentFormatting';
import type { RoundThread, ThreadHistory } from '../hooks/useRounds';

import {
  addressedComments,
  askOutcome,
  askPlace,
  changeAt,
  contextChunk,
  draftSummary,
  focusChunks,
  followUpOn,
  lensViewsFor,
  lineNow,
  nextOpen,
  sideBySide,
  sourcesOf,
  viewsNamed,
  wholeFileRows,
} from './askReview';

const thread = (file: string): CommentThread =>
  ({ id: 't', file, line: 6, side: 'new', messages: [] }) as unknown as CommentThread;
const part = (file: string, replies = 1): RoundThread => ({
  thread: thread(file),
  sent: [{ id: 's', body: 'x', author: 'User', createdAt: '', updatedAt: '' }],
  replies: Array.from({ length: replies }, (_, i) => ({
    id: `r${i}`,
    body: 'done',
    createdAt: '',
    updatedAt: '',
  })),
});
const history = (patch: Partial<ThreadHistory>): ThreadHistory => ({
  start: 4,
  end: 4,
  segments: [],
  at: {},
  ...patch,
});
const segment = (round: number, added: number, removed: number) => ({
  round,
  added,
  removed,
  patch: '',
});

describe('askOutcome', () => {
  it('says changed when the round changed lines near the ask', () => {
    const h = history({ segments: [segment(2, 3, 1)] });
    expect(askOutcome(part('a.ts'), h, 2)).toEqual({ outcome: 'changed', added: 3, removed: 1 });
  });

  it('says unchanged when the agent replied but the code stayed', () => {
    const h = history({ segments: [segment(1, 3, 1)] });
    expect(askOutcome(part('a.ts'), h, 2).outcome).toBe('unchanged');
  });

  it('says removed when the round removed every line', () => {
    const h = history({ segments: [segment(2, 0, 2)], removedIn: 2 });
    expect(askOutcome(part('a.ts'), h, 2).outcome).toBe('removed');
  });

  it('says silent with no reply and no change', () => {
    expect(askOutcome(part('a.ts', 0), history({}), 2).outcome).toBe('silent');
  });

  it('says answered for a whole-review ask with a reply', () => {
    expect(askOutcome(part('general'), undefined, 1).outcome).toBe('answered');
    expect(askOutcome(part('general', 0), undefined, 1).outcome).toBe('silent');
  });
});

describe('askPlace', () => {
  it('never gives a removed line its stale number', () => {
    const h = history({ removedIn: 2, at: { 0: { start: 6, end: 6 }, 2: { start: 4, end: 4 } } });
    expect(askPlace('src/db.ts', h, 2, true)).toEqual({
      text: 'was db.ts:6 · removed in Round 2',
      range: { start: 6, end: 6 },
      gone: true,
    });
  });

  it('gives the lines as the round closed', () => {
    const h = history({ at: { 1: { start: 12, end: 14 } } });
    expect(askPlace('src/users.ts', h, 1).text).toBe('src/users.ts:12–14');
  });

  it('shows lines removed later as they were in an earlier round', () => {
    const h = history({ removedIn: 3, at: { 2: { start: 6, end: 6 } } });
    expect(askPlace('a.ts', h, 2)).toMatchObject({ text: 'a.ts:6', gone: false });
  });
});

const line = (type: DiffLine['type'], oldN?: number, newN?: number): DiffLine => ({
  type,
  content: `${type}${oldN ?? ''}/${newN ?? ''}`,
  ...(oldN !== undefined ? { oldLineNumber: oldN } : {}),
  ...(newN !== undefined ? { newLineNumber: newN } : {}),
});

describe('focusChunks', () => {
  // Two changes far apart in one chunk: line 2 and line 12.
  const lines: DiffLine[] = [
    line('normal', 1, 1),
    line('delete', 2),
    line('add', undefined, 2),
    ...Array.from({ length: 9 }, (_, i) => line('normal', i + 3, i + 3)),
    line('delete', 12),
    line('add', undefined, 12),
    line('normal', 13, 13),
  ];
  const chunks: DiffChunk[] = [
    { header: '', oldStart: 1, oldLines: 13, newStart: 1, newLines: 13, lines },
  ];

  it('keeps only the changes in the patch, with context', () => {
    const focused = focusChunks(chunks, '@@ -12 +12 @@\n-a\n+b', 3);
    expect(focused).toHaveLength(1);
    expect(focused[0]?.lines.map((l) => l.oldLineNumber ?? l.newLineNumber)).toEqual([
      9, 10, 11, 12, 12, 13,
    ]);
    expect(focused[0]?.header).toBe('@@ -9 +9 @@');
  });

  it('leaves the chunks alone when the patch matches nothing', () => {
    expect(focusChunks(chunks, '@@ -40 +40 @@')).toBe(chunks);
    expect(focusChunks(chunks, '')).toBe(chunks);
  });
});

describe('changeAt', () => {
  const chunks: DiffChunk[] = [
    {
      header: '',
      oldStart: 1,
      oldLines: 5,
      newStart: 1,
      newLines: 4,
      lines: [
        line('normal', 1, 1),
        line('delete', 2),
        line('add', undefined, 2),
        line('normal', 3, 3),
        line('delete', 4),
        line('normal', 5, 4),
      ],
    },
  ];

  it('finds the change a marked line belongs to, and no other', () => {
    expect(changeAt(chunks, 2)).toBe('@@ -2,1 +2,1 @@');
    expect(changeAt(chunks, 3)).toBeUndefined();
  });

  it('finds removed lines from the line now in their place', () => {
    expect(changeAt(chunks, 4)).toBe('@@ -4,1 +4,0 @@');
  });
});

describe('sourcesOf', () => {
  const contents = [1, 2].map((n) => ({
    round: { n, sentAt: '' },
    threads: n === 1 ? [part('a.ts')] : [],
    general: [],
    fromAgent: [],
  }));
  const histories = {
    t: history({ segments: [{ ...segment(2, 1, 1), patch: '@@ -2 +2 @@\n-a\n+b' }] }),
  };

  it('finds the comment behind a change, in the round it was last part of', () => {
    const found = sourcesOf('@@ -2,1 +2,1 @@', 'a.ts', 2, contents, histories);
    expect(found.map(({ round, item }) => [round, item])).toEqual([[1, 't']]);
  });

  it('finds none for another change, file or round', () => {
    expect(sourcesOf('@@ -9,1 +9,1 @@', 'a.ts', 2, contents, histories)).toEqual([]);
    expect(sourcesOf('@@ -2,1 +2,1 @@', 'b.ts', 2, contents, histories)).toEqual([]);
    expect(sourcesOf('@@ -2,1 +2,1 @@', 'a.ts', 1, contents, histories)).toEqual([]);
  });
});

describe('addressedComments', () => {
  const round = (n: number, sent: boolean, doneAt?: string) => ({
    round: { n, sentAt: '', doneAt },
    threads: sent ? [part('a.ts')] : [],
    general: [],
    fromAgent: [],
  });
  const changedIn = (n: number) => ({ t: history({ segments: [segment(n, 1, 1)] }) });
  const ids = (...args: Parameters<typeof addressedComments>) =>
    addressedComments(...args).map((done) => [done.round, done.item, done.start]);

  it('finds a comment whose finished round changed its lines', () => {
    const split = { contents: [round(1, true, 'x')], drafts: [] };
    expect(ids(split, changedIn(1))).toEqual([[1, 't', 4]]);
  });

  it('leaves one answered in words, or still with the agent', () => {
    expect(ids({ contents: [round(1, true, 'x')], drafts: [] }, { t: history({}) })).toEqual([]);
    expect(ids({ contents: [round(1, true)], drafts: [] }, changedIn(1))).toEqual([]);
  });

  it('leaves one with options you have yet to pick from', () => {
    const asked = part('a.ts');
    asked.thread.messages = [
      { ...asked.replies[0]!, author: 'Agent', body: '- (a) Keep\n- (b) Drop' },
    ];
    const contents = [{ ...round(1, true, 'x'), threads: [asked] }];
    expect(ids({ contents, drafts: [] }, changedIn(1))).toEqual([]);
  });

  it('leaves one you followed up on, sent or not', () => {
    const contents = [round(1, true, 'x')];
    expect(ids({ contents, drafts: [part('a.ts')] }, changedIn(1))).toEqual([]);
    const later = [{ ...contents[0]!, next: { n: 2, sentAt: '' } }, round(2, true, 'x')];
    expect(ids({ contents: later, drafts: [] }, changedIn(1))).toEqual([]);
  });
});

describe('sideBySide', () => {
  it('pairs removals with the additions after them', () => {
    const rows = sideBySide([
      line('normal', 1, 1),
      line('delete', 2),
      line('delete', 3),
      line('add', undefined, 2),
      line('normal', 4, 3),
    ]);
    expect(rows.map((r) => [r.left?.oldLineNumber, r.right?.newLineNumber])).toEqual([
      [1, 1],
      [2, 2],
      [3, undefined],
      [4, 3],
    ]);
  });
});

describe('contextChunk', () => {
  it('cuts the lines around a range', () => {
    const chunk = contextChunk('a\nb\nc\nd\ne\nf\n', { start: 2, end: 2 }, 1);
    expect(chunk.lines.map((l) => l.content)).toEqual(['a', 'b', 'c']);
    expect(chunk.lines[0]?.newLineNumber).toBe(1);
  });
});

describe('lensViewsFor', () => {
  const source = '// lens userFlow: src/users.ts:11-16\n// lens other: src/db.ts:1-3\nmodel {}';
  it('finds the views whose lens covers the lines', () => {
    expect(lensViewsFor(source, 'src/users.ts', { start: 12, end: 12 })).toEqual(['userFlow']);
    expect(lensViewsFor(source, 'src/users.ts', { start: 2, end: 4 })).toEqual([]);
    expect(lensViewsFor(undefined, 'src/users.ts', { start: 12, end: 12 })).toEqual([]);
  });
});

describe('viewsNamed', () => {
  it('finds view ids named in backticks', () => {
    expect(viewsNamed('See `userFlow` and `ids`.', new Set(['userFlow', 'index']))).toEqual([
      'userFlow',
    ]);
  });
});

describe('followUpOn', () => {
  const said = (id: string, body: string): RoundThread => ({
    thread: { ...thread('src/a.ts'), id },
    sent: [{ id: `${id}-m`, body, author: 'User', createdAt: '', updatedAt: '' }],
    replies: [],
  });
  const round = (n: number, threads: RoundThread[]) => ({
    round: { n, sentAt: '' },
    threads,
    general: [],
    fromAgent: [],
  });
  const isLinked = (id: string) => id === 'line';

  it('counts a comment on a line written from the ask, and says where it is', () => {
    const split = { contents: [round(1, [])], drafts: [said('line', 'break'), said('other', 'x')] };

    expect(followUpOn('ask', 1, split, isLinked)).toEqual({
      round: undefined,
      messages: [{ id: 'line-m', body: 'break', place: 'a.ts:6' }],
    });
  });

  it('says which round it went out in', () => {
    const split = {
      contents: [round(1, []), round(2, [said('ask', 'no'), said('line', 'break')])],
      drafts: [],
    };

    const found = followUpOn('ask', 1, split, isLinked);
    expect(found?.round).toBe(2);
    expect(found?.messages.map((message) => message.body)).toEqual(['no', 'break']);
  });

  it('leaves the ask open when its comment was removed', () => {
    const split = { contents: [round(1, [])], drafts: [said('other', 'x')] };

    expect(followUpOn('ask', 1, split, isLinked)).toBeUndefined();
  });
});

describe('nextOpen', () => {
  const ids = ['a', 'b', 'c'];
  it('goes to the next open ask, round to the start', () => {
    expect(nextOpen(ids, (id) => id === 'b', 'a')).toBe('c');
    expect(nextOpen(ids, (id) => id !== 'a', 'b')).toBe('a');
  });
  it('returns null when every ask is settled', () => {
    expect(nextOpen(ids, () => true, 'a')).toBeNull();
  });
});

describe('wholeFileRows', () => {
  const line = (
    type: DiffLine['type'],
    content: string,
    oldLineNumber?: number,
    newLineNumber?: number,
  ): DiffLine => ({ type, content, oldLineNumber, newLineNumber });
  const chunk = (lines: DiffLine[]): DiffChunk => ({
    header: '',
    oldStart: 1,
    oldLines: 0,
    newStart: 1,
    newLines: 0,
    lines,
  });

  it('marks added lines and puts removed ones back where they were', () => {
    const rows = wholeFileRows('a\nB\nc\nd\n', [
      chunk([
        line('normal', 'a', 1, 1),
        line('delete', 'b', 2),
        line('add', 'B', undefined, 2),
        line('normal', 'c', 3, 3),
      ]),
    ]);
    expect(rows.map((r) => `${r.type}:${r.content}`)).toEqual([
      'normal:a',
      'delete:b',
      'add:B',
      'normal:c',
      'normal:d',
    ]);
  });

  it('keeps lines removed at the end of the file', () => {
    const rows = wholeFileRows('a\n', [chunk([line('normal', 'a', 1, 1), line('delete', 'z', 2)])]);
    expect(rows.map((r) => r.content)).toEqual(['a', 'z']);
  });
});

describe('draftSummary', () => {
  it('counts line comments and whole-change comments apart', () => {
    expect(draftSummary([part('src/a.ts'), part('src/b.ts'), part(GENERAL_THREAD_PATH)])).toBe(
      '2 line comments, 1 on the whole change',
    );
    expect(draftSummary([part('src/a.ts')])).toBe('1 line comment');
  });
});

describe('lineNow', () => {
  it('follows a line past lines added and removed above it', () => {
    const at = lineNow('a\nb\nc\nd\n', 'new\na\nc\nd\n');
    expect([1, 2, 3, 4].map(at)).toEqual([2, undefined, 3, 4]);
  });
});
