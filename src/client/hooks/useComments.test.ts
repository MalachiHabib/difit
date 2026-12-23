import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DiffCommentThread } from '../../types/diff';

import { useComments } from './useComments';

const at = '2026-01-01T00:00:00Z';
const thread = (id: string): DiffCommentThread => ({
  id,
  filePath: 'a.ts',
  createdAt: at,
  updatedAt: at,
  position: { side: 'new', line: 1 },
  messages: [{ id: `${id}-m`, body: 'Hi', createdAt: at, updatedAt: at }],
});
const answer = (version: number, ...ids: string[]) =>
  Response.json({ id: ids.at(-1), version, threads: ids.map(thread) });

const apiUrl = (path: string) => `/r/1${path}?base=a`;
const fetchMock = vi.fn<typeof fetch>();
const calls = () =>
  fetchMock.mock.calls.slice(1).map(([url, init]) => [init?.method, url, init?.body ?? null]);

let version = 0;
async function open() {
  fetchMock.mockResolvedValueOnce(answer(1, 'saved'));
  const view = renderHook(() => useComments(apiUrl, true, version));
  await waitFor(() => expect(view.result.current.threads).toHaveLength(1));
  return view;
}
const ids = ({ threads }: { threads: DiffCommentThread[] }) => threads.map(({ id }) => id);

describe('useComments', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('adds a comment with one call, shows what the server answers and keeps none itself', async () => {
    const { result } = await open();
    fetchMock.mockResolvedValueOnce(answer(2, 'saved', 'new'));

    let id = '';
    await act(async () => {
      id = await result.current.addThread({ filePath: 'b.ts', body: 'x', side: 'new', line: 2 });
    });

    expect(id).toBe('new');
    expect(ids(result.current)).toEqual(['saved', 'new']);
    expect(calls()).toEqual([
      [
        'POST',
        '/r/1/api/comments?base=a',
        '{"filePath":"b.ts","body":"x","position":{"side":"new","line":2}}',
      ],
    ]);
    expect(localStorage.length).toBe(0);
  });

  it('sends each other action to the comment it is about', async () => {
    const { result } = await open();
    fetchMock.mockImplementation(() => Promise.resolve(answer(2)));

    await act(async () => {
      await result.current.replyToThread('t', 'yes');
      await result.current.updateMessage('t', 'm', 'no');
      await result.current.removeMessage('t', 'm');
      await result.current.removeThread('t');
    });

    expect(calls()).toEqual([
      ['POST', '/r/1/api/comments/t/messages?base=a', '{"body":"yes"}'],
      ['PATCH', '/r/1/api/comments/t/messages/m?base=a', '{"body":"no"}'],
      ['DELETE', '/r/1/api/comments/t/messages/m?base=a', null],
      ['DELETE', '/r/1/api/comments/t?base=a', null],
    ]);
  });

  it('throws when a comment did not save, and leaves the page as it was', async () => {
    const { result } = await open();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));

    await expect(result.current.removeThread('saved')).rejects.toThrow('500');

    expect(ids(result.current)).toEqual(['saved']);
  });

  it('loads again when the version changes, but ignores an answer older than what shows', async () => {
    const { result, rerender } = await open();
    let answerLate = (_: Response) => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answerLate = resolve)));
    version += 1;
    rerender();
    fetchMock.mockResolvedValueOnce(answer(3, 'saved', 'new'));
    await act(() => result.current.replyToThread('saved', 'yes'));

    await act(async () => answerLate(answer(2, 'saved')));

    expect(ids(result.current)).toEqual(['saved', 'new']);
  });
});
