import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Command } from 'commander';
import { fetch } from 'undici';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createCommentCommand } from './cli/comment.js';
import { createCommitCommand } from './cli/commit.js';
import { createLookCommand } from './cli/look.js';
import { createNoiseCommand } from './cli/noise.js';
import { closeReview, openReview } from './cli/reviewClient.js';
import type { CommitState } from './review/commitRequest.js';
import type { Look, ReviewContents } from './review/model.js';
import { startHub } from './server/hub.js';
import type { DiffResponse, FileChange } from './types/diff.js';
import type { ReviewSummary } from './types/reviews.js';
import { DiffMode } from './types/watch.js';
import { createDiffSelection } from './utils/diffSelection.js';

let dir: string;
let repo: string;
let server: Server;
let hub: string;

const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
);
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repo, env: gitEnv, stdio: 'pipe' });
const edit = (text: string) => writeFileSync(join(repo, 'app.ts'), text);

const openOn = async (base: string) =>
  (
    await openReview({
      repoPath: repo,
      selection: createDiffSelection(base, '.'),
      diffMode: DiffMode.DOT,
    })
  ).id;
const reviewsInHub = async () =>
  ((await (await fetch(`${hub}/api/reviews`)).json()) as ReviewSummary[]).map(({ id }) => id);

const page = (review: string) => {
  const call = async <T>(path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(`${hub}/r/${review}/api/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    expect(response.status).toBe(200);
    return (await response.json()) as T;
  };
  return {
    files: async () => (await call<DiffResponse>('diff')).files.map(({ path }) => path),
    contents: () => call<ReviewContents>('review'),
    messages: async () =>
      (await call<ReviewContents>('review')).comments.map(({ messages }) =>
        messages.map(({ body }) => body),
      ),
    comment: (body: string) =>
      call('comments', 'POST', {
        type: 'thread',
        filePath: 'app.ts',
        position: { side: 'new', line: 1 },
        author: 'User',
        body,
      }),
    send: () => call('sends', 'POST'),
    changedSince: async (round: number) =>
      (await call<{ files: FileChange[] }>(`rounds/${round}/changes`)).files,
    ask: async (body: string) =>
      (await call<{ look: Look }>('looks', 'POST', { file: 'app.ts', start: 1, end: 1, body }))
        .look,
    commit: (step: string, message?: string) =>
      call<CommitState>(`commit/${step}`, 'POST', { message }),
  };
};

const agent = async (command: Command, ...args: string[]) => {
  const print = vi.spyOn(console, 'log').mockImplementation(() => {});
  await command.parseAsync(args, { from: 'user' });
  const printed = print.mock.calls.flat().join('\n');
  print.mockRestore();
  return printed;
};
const agentHears = (review: string, after: number) =>
  agent(createCommentCommand(), 'wait', '--review', review, '--after', String(after));

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'reins-'));
  repo = join(dir, 'repo');
  execFileSync('git', ['init', '-q', '-b', 'main', repo], { env: gitEnv });
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  edit('one\n');
  writeFileSync(join(repo, 'pnpm.lock'), 'one\n');
  git('add', '.');
  git('commit', '-qm', 'one');
  git('branch', 'older');
  edit('two\n');
  writeFileSync(join(repo, 'pnpm.lock'), 'two\n');

  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('REINS_CONFIG_DIR', join(dir, 'config'));
  server = await startHub(0, '127.0.0.1');
  const { port } = server.address() as AddressInfo;
  vi.stubEnv('REINS_HUB_PORT', String(port));
  hub = `http://127.0.0.1:${port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

it('opening a review adds it to the hub, and closing it takes it away', async () => {
  const review = await openOn('HEAD');
  expect(await reviewsInHub()).toEqual([review]);
  expect(await page(review).files()).toEqual(['app.ts', 'pnpm.lock']);

  await closeReview(review);
  expect(await reviewsInHub()).toEqual([]);
});

it('a comment reaches the agent when you send, and its reply reaches you', async () => {
  const review = await openOn('HEAD');
  await page(review).comment('Why two?');
  await page(review).send();
  expect(await agentHears(review, 0)).toContain('Why two?');

  const reply = {
    type: 'reply',
    filePath: 'app.ts',
    position: { side: 'new', line: 1 },
    body: 'It was one too few.',
  };
  await agent(createCommentCommand(), 'add', '--review', review, JSON.stringify(reply));
  expect(await page(review).messages()).toEqual([['Why two?', 'It was one too few.']]);
});

it('a round shows what the agent changed after you sent it', async () => {
  const review = await openOn('HEAD');
  await page(review).comment('Make it three');
  await page(review).send();
  expect(await page(review).changedSince(1)).toEqual([]);

  edit('three\n');
  expect((await page(review).changedSince(1)).map(({ path }) => path)).toEqual(['app.ts']);
});

it('comments are still there when the review is opened again', async () => {
  const review = await openOn('HEAD');
  await page(review).comment('Remember me');
  await closeReview(review);

  const again = await openOn('HEAD');
  expect(await page(again).messages()).toEqual([['Remember me']]);
});

it('hiding files in one review leaves the others alone', async () => {
  const review = await openOn('HEAD');
  const other = await openOn('older');
  await agent(createNoiseCommand(), 'hide', '--review', review, '*.lock');

  expect((await page(review).contents()).hidden).toEqual(['*.lock']);
  expect((await page(other).contents()).hidden).toEqual([]);
});

it('the agent answers a question about the code', async () => {
  const review = await openOn('HEAD');
  const question = await page(review).ask('Who uses this?');
  expect(await agentHears(review, 0)).toContain('Who uses this?');

  await agent(createLookCommand(), 'answer', '--review', review, question.id, 'Nobody.');
  const [look] = (await page(review).contents()).looks;
  expect(look?.messages.map(({ from, body }) => [from, body])).toEqual([
    ['reviewer', 'Who uses this?'],
    ['agent', 'Nobody.'],
  ]);
});

it('the agent commits only with a message you approved', async () => {
  const review = await openOn('HEAD');
  await page(review).commit('request');
  await agent(createCommitCommand(), 'propose', '--review', review, '--message', 'feat: two');
  const { request } = await page(review).commit('approve', 'feat: count to two');
  expect(request?.status).toBe('approved');
  expect(await agentHears(review, 1)).toContain('feat: count to two');
});
