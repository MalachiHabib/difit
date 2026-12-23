import type { Server } from 'node:http';

import { afterEach, beforeEach, expect, it } from 'vitest';

// Set environment variable to skip fetch mocking
process.env.VITEST_SERVER_TEST = 'true';

import type { Comment } from '../review/model.js';

import { serveReview } from './testReview.js';

const { fetch } = await import('undici');

// What a review does is tested in src/review. This is about what the API answers.
let server: Server;
let url: string;
beforeEach(async () => {
  ({ server, url } = await serveReview({
    stdinDiff: 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-one\n+two\n',
  }));
});
afterEach(() => new Promise((resolve) => server.close(resolve)));

type Answer = { version: number; comments: Comment[]; ids: string[]; error?: string };
const call = async (method: string, path: string, body?: unknown) => {
  const response = await fetch(`${url}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: (await response.json()) as Answer };
};
const comment = {
  type: 'thread',
  filePath: 'a.ts',
  position: { side: 'new', line: 1 },
  body: 'One',
  author: 'User',
};

it('answers each change with the whole review, one version on', async () => {
  const added = await call('POST', '/comments', comment);
  const [id] = added.data.ids;
  expect(added.data.comments).toHaveLength(1);

  const edited = await call('PATCH', `/comments/${id}/messages/${id}`, { body: 'Uno' });
  expect(edited.data.comments[0]?.messages[0]?.body).toBe('Uno');
  expect(edited.data.version).toBe(added.data.version + 1);
  expect((await call('GET', '/review')).data).toEqual(edited.data);

  expect((await call('DELETE', `/comments/${id}`)).data.comments).toEqual([]);
});

it('gives each reason for turning something away its own status', async () => {
  expect(await call('POST', '/comments', { ...comment, body: '' })).toEqual({
    status: 400,
    data: { error: 'Invalid comment import field: body' },
  });
  expect((await call('DELETE', '/comments/nope')).status).toBe(404);
  expect((await call('DELETE', '/comments/nope/messages/nope')).status).toBe(404);
  expect((await call('POST', '/comments/ack', { names: ['a.ts:L9'] })).status).toBe(404);
  expect((await call('POST', '/commit/approve', { message: 'feat: x' })).status).toBe(409);
  expect((await call('GET', '/rounds/1/diff')).status).toBe(404);
});

it('gives an agent the comments as text', async () => {
  await call('POST', '/comments', comment);
  expect(await (await fetch(`${url}/api/comments/text`)).text()).toContain('a.ts:L1\nOne');
});
