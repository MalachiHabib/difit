import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DiffCommentThread } from '../../types/diff';
import { useCommentSync } from './useCommentSync';
import { useDiffComments } from './useDiffComments';

const saved: DiffCommentThread = {
  id: 'saved',
  filePath: 'a.ts',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  position: { side: 'new', line: 1 },
  messages: [
    {
      id: 'saved',
      body: 'Hi',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ],
};

const getCommentApiUrl = (path: string) => path;
const clearViewedFiles = vi.fn();
const fetchMock = vi.fn<typeof fetch>();
const sent = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)) as { threads: DiffCommentThread[] });

const renderComments = () =>
  renderHook(() => {
    const comments = useDiffComments();
    const sync = useCommentSync({
      getCommentApiUrl,
      commentsContextKey: 'review',
      shouldClear: false,
      clearViewedFiles,
      threads: comments.threads,
      replaceThreads: comments.replaceThreads,
    });
    return { ...comments, ...sync };
  });

const addComment = (add: ReturnType<typeof useDiffComments>['addThread']) =>
  act(() => void add({ filePath: 'b.ts', body: 'New', side: 'new', line: 2 }));

describe('useCommentSync', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('shows the comments the server has, sends changes to it and keeps none in the browser', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json({ version: 1, threads: [saved] })),
    );
    const { result } = renderComments();
    await waitFor(() => expect(result.current.threads).toEqual([saved]));
    expect(sent()).toEqual([]);

    addComment(result.current.addThread);

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]?.threads.map(({ filePath }) => filePath)).toEqual(['a.ts', 'b.ts']);
    expect(localStorage.length).toBe(0);
  });

  it('sends an empty list once the last comment is removed', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json({ version: 1, threads: [saved] })),
    );
    const { result } = renderComments();
    await waitFor(() => expect(result.current.threads).toEqual([saved]));

    act(() => result.current.removeThread('saved'));

    await waitFor(() => expect(sent()).toEqual([{ threads: [], baseVersion: 1 }]));
  });

  it('sends nothing when the comments failed to load, so the saved ones stay', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 500 })));
    const { result } = renderComments();
    await waitFor(() => expect(consoleError).toHaveBeenCalled());

    addComment(result.current.addThread);
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    expect(result.current.threads).toHaveLength(1);
    expect(sent()).toEqual([]);
    consoleError.mockRestore();
  });
});
