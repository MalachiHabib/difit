import { act, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { Comment } from '../review/model';

import { renderHook } from './api/testing';
import { useReview } from './useReview';

const comment = (id: string): Comment => ({ id, on: 'review', messages: [] });
const answer = (version: number, ...ids: string[]) =>
  Response.json({ version, ids, comments: ids.map(comment), rounds: [], looks: [] });

const fetchMock = vi.fn<typeof fetch>();
/** Opens a review that has one comment, `saved`, at version 1. */
async function open() {
  fetchMock.mockResolvedValueOnce(answer(1, 'saved'));
  const view = renderHook(({ version }) => useReview(version), { initialProps: { version: 1 } });
  await waitFor(() => expect(view.result.current.comments).toHaveLength(1));
  const ids = () => view.result.current.comments.map(({ id }) => id);
  return { ...view, ids };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

it('does each action with one call, and shows what the server answers', async () => {
  const { result, ids, rerender } = await open();
  fetchMock.mockResolvedValueOnce(answer(2, 'saved', 'new'));
  await act(() => result.current.replyToThread('saved', 'yes'));

  const [url, init] = fetchMock.mock.calls[1] ?? [];
  expect([init?.method, url]).toEqual(['POST', '/api/comments']);
  expect(JSON.parse(init?.body as string)).toEqual({
    type: 'reply',
    threadId: 'saved',
    body: 'yes',
    author: 'User',
  });
  expect(ids()).toEqual(['saved', 'new']);

  // The poll then says version 2, which is already on the page.
  rerender({ version: 2 });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('changes nothing and says so when a call fails', async () => {
  const { result, ids } = await open();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
  await expect(result.current.removeThread('saved')).rejects.toThrow('500');
  expect(ids()).toEqual(['saved']);
});

it('loads again for a newer version, but never shows an answer older than what it has', async () => {
  const { result, ids, rerender } = await open();
  let answerLate = (_: Response) => {};
  fetchMock.mockReturnValueOnce(new Promise((resolve) => (answerLate = resolve)));
  rerender({ version: 2 });
  fetchMock.mockResolvedValueOnce(answer(3, 'saved', 'new'));
  await act(() => result.current.replyToThread('saved', 'yes'));
  await act(async () => answerLate(answer(2, 'saved')));
  expect(ids()).toEqual(['saved', 'new']);
});
