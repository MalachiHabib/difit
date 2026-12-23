import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { api } from './api';
import { createQueryClient } from './queryClient';
import './testing';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const load = async () => {
  const outcome = createQueryClient()
    .fetchQuery({ queryKey: ['x'], queryFn: () => api.get('/x') })
    .catch((error: Error) => error.message);
  await vi.runAllTimersAsync();
  return outcome;
};

it('tries again when the server fails', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
  fetchMock.mockResolvedValueOnce(Response.json('loaded'));
  expect(await load()).toBe('loaded');
});

it('takes a refusal as the answer', async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 404, statusText: 'Not Found' }));
  expect(await load()).toBe('404 Not Found');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('never sends an action twice', async () => {
  fetchMock.mockRejectedValue(new TypeError('fetch failed'));
  const client = createQueryClient();
  const action = client
    .getMutationCache()
    .build(client, { mutationFn: () => api.post('/x') })
    .execute(undefined);
  await expect(action).rejects.toThrow('fetch failed');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
