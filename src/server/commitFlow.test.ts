import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Set environment variable to skip fetch mocking
process.env.VITEST_SERVER_TEST = 'true';

import type { CommitState } from '../utils/commitRequest.js';
import { createDiffSelection } from '../utils/diffSelection.js';

import { startServer } from './server.js';

const { fetch } = await import('undici');

// Runs against a real repository with a real remote, since what happened comes from git.
describe('finishing a review', () => {
  let dir: string;
  let repo: string;
  let server: Server | undefined;
  let base: string;
  // Inside a git hook these point at the real repository; the test must not touch it.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8', env, stdio: 'pipe' }).trim();

  const launch = async () => {
    const started = await startServer({
      selection: createDiffSelection('HEAD', '.'),
      repoPath: repo,
      preferredPort: 9310,
      openBrowser: false,
      keepAlive: true,
    });
    server = started.server;
    base = `http://localhost:${started.port}`;
  };
  const stop = async () => {
    server?.closeAllConnections();
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = undefined;
  };

  const post = (path: string, body: object = {}) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const read = async <T>(path: string) => (await (await fetch(`${base}${path}`)).json()) as T;
  const state = () => read<CommitState>('/api/commit');
  const sends = async () => (await read<{ count: number }>('/api/review-submissions')).count;
  const rounds = async () =>
    (await read<{ rounds: { n: number; doneAt?: string }[] }>('/api/rounds')).rounds;
  const agentWaitsAgain = async () =>
    post('/api/review-submissions/idle', { after: await sends() });
  const proposeAndApprove = async () => {
    await post('/api/commit/request');
    await post('/api/commit/proposal', { message: 'feat: two' });
    await agentWaitsAgain();
    await post('/api/commit/approve', { message: 'feat: two, edited' });
  };

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'reins-commit-'));
    repo = join(dir, 'repo');
    execFileSync('git', ['init', '-q', '--bare', join(dir, 'remote.git')], { env });
    execFileSync('git', ['init', '-q', '-b', 'feature', repo], { env });
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    git('remote', 'add', 'origin', join(dir, 'remote.git'));
    writeFileSync(join(repo, 'a.txt'), 'one\n');
    git('add', '-A');
    git('commit', '-qm', 'one');
    writeFileSync(join(repo, 'a.txt'), 'two\n');
    await launch();
  });

  afterEach(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('goes from a proposed message to a commit to a push, as git shows each one', async () => {
    expect((await state()).repo).toEqual({
      branch: 'feature',
      isDirty: true,
      isPushed: false,
      canPush: true,
    });

    await proposeAndApprove();
    const approved = await (await fetch(`${base}/api/comments-output`)).text();
    expect(approved).toContain('feat: two, edited');
    expect(approved).toContain("Don't push");

    git('commit', '-qam', 'feat: two, edited');
    await agentWaitsAgain();
    const committed = await state();
    expect(committed.request?.status).toBe('committed');
    expect(committed.repo).toMatchObject({ isDirty: false, isPushed: false, canPush: true });

    expect((await post('/api/commit/push')).status).toBe(200);
    expect(await (await fetch(`${base}/api/comments-output`)).text()).toContain(
      'The reviewer said to push',
    );
    git('push', '-q', 'origin', 'feature');
    await agentWaitsAgain();
    const pushed = await state();
    expect(pushed.request?.status).toBe('committed');
    expect(pushed.repo).toMatchObject({ isPushed: true, canPush: false });
    expect((await post('/api/commit/push')).status).toBe(409);
  });

  it('asks again when the agent came back without committing', async () => {
    await proposeAndApprove();
    await agentWaitsAgain();

    expect((await state()).request).toMatchObject({
      status: 'proposed',
      message: 'feat: two, edited',
    });
  });

  it('wakes the agent without starting a round, and numbers the next round on from the last', async () => {
    await post('/api/review-submissions');
    await agentWaitsAgain();
    await proposeAndApprove();
    expect(await sends()).toBe(3);
    expect((await rounds()).map((round) => round.n)).toEqual([1]);

    await post('/api/review-submissions');
    await agentWaitsAgain();
    const after = await rounds();
    expect(after.map((round) => round.n)).toEqual([1, 2]);
    expect(after[1]?.doneAt).toEqual(expect.any(String));
  });

  it('drops the request when the reviewer sends more feedback', async () => {
    await post('/api/commit/request');
    await post('/api/review-submissions');

    expect((await state()).request).toBeNull();
    expect((await post('/api/commit/proposal', { message: 'late' })).status).toBe(409);
  });

  it('refuses to push while the agent is still on the commit', async () => {
    await proposeAndApprove();

    expect((await post('/api/commit/push')).status).toBe(409);
  });

  it('keeps the rounds when the commit moves the base of the review', async () => {
    await post('/api/review-submissions');
    await agentWaitsAgain();
    await proposeAndApprove();
    git('commit', '-qam', 'feat: two, edited');
    await agentWaitsAgain();

    await read('/api/diff?base=HEAD&target=.&reload=1');
    expect((await rounds()).map((round) => round.n)).toEqual([1]);
  });

  it('counts sends on from a relaunch, so a waiting agent misses none', async () => {
    await post('/api/review-submissions');
    await post('/api/commit/request');
    await stop();
    await launch();

    expect(await sends()).toBe(2);
  });
});
