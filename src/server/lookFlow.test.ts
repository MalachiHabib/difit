import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Set environment variable to skip fetch mocking
process.env.VITEST_SERVER_TEST = 'true';

import type { Look } from '../types/look.js';
import { createDiffSelection } from '../utils/diffSelection.js';

import { startServer } from './server.js';

const { fetch } = await import('undici');

describe('looking closer', () => {
  let repo: string;
  let server: Server | undefined;
  let base: string;
  // Inside a git hook these point at the real repository; the test must not touch it.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, env, stdio: 'pipe' });

  const launch = async () => {
    const started = await startServer({
      selection: createDiffSelection('HEAD', '.'),
      repoPath: repo,
      preferredPort: 9330,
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
  const post = async <T>(path: string, body: object = {}) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: (await response.json()) as T };
  };
  const read = async <T>(path: string) => (await (await fetch(`${base}${path}`)).json()) as T;
  const submissions = () => read<{ count: number; questions: number }>('/api/review-submissions');
  const looks = async () => (await read<{ looks: Look[] }>('/api/looks')).looks;
  const ask = async (body: string, more: object = {}) =>
    (await post<{ look: Look }>('/api/looks', { file: 'a.ts', start: 1, end: 2, body, ...more }))
      .data.look;
  const take = async () => (await post<{ text: string }>('/api/looks/take')).data.text;
  const output = async () => (await fetch(`${base}/api/comments-output`)).text();

  beforeEach(async () => {
    repo = mkdtempSync(join(tmpdir(), 'difit-looks-'));
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'a.ts'), 'one\n');
    git('add', '-A');
    git('commit', '-qm', 'one');
    writeFileSync(join(repo, 'a.ts'), 'two\nthree\n');
    await launch();
  });
  afterEach(async () => {
    await stop();
    rmSync(repo, { recursive: true, force: true });
  });

  it('gets a question to the agent once, without a send or a round', async () => {
    const look = await ask('why two?');
    expect(await submissions()).toMatchObject({ count: 0, questions: 1 });
    expect(await take()).toContain(`Design question ${look.id} on a.ts:L1-L2\nReviewer: why two?`);
    expect(await submissions()).toMatchObject({ count: 0, questions: 0 });
    expect((await read<{ rounds: unknown[] }>('/api/rounds')).rounds).toEqual([]);
  });

  it('names the function a question is in', async () => {
    writeFileSync(join(repo, 'a.ts'), 'function two() {\n  return 2;\n}\n');
    expect((await ask('why two?', { start: 2 })).name).toBe('two');
  });

  it('keeps the answer, and a follow-up question goes out on its own', async () => {
    const { id } = await ask('why two?');
    await take();
    expect((await post(`/api/looks/${id}/answer`, { body: 'Because.' })).status).toBe(200);
    expect((await looks())[0]?.messages.map((m) => m.from)).toEqual(['reviewer', 'agent']);
    await ask('and three?', { id });
    expect(await looks()).toHaveLength(1);
    const text = await take();
    expect(text).toContain('and three?');
    expect(text).not.toContain('why two?');
  });

  it('holds only the open spot when comments go out', async () => {
    const { id } = await ask('why two?');
    await post('/api/review-submissions');
    expect(await output()).toContain(
      "Don't change this code yet; do everything else:\n- a.ts:L1-L2",
    );
    await fetch(`${base}/api/looks/${id}`, { method: 'DELETE' });
    expect(await output()).not.toContain('a.ts:L1-L2');
  });

  it('is settled by its comment, and gone once that comment is sent', async () => {
    const { id } = await ask('why two?');
    const thread = {
      id: 't1',
      filePath: 'a.ts',
      position: { side: 'new', line: 2 },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      messages: [
        {
          id: 'm1',
          body: 'Build this',
          author: 'User',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
    await post('/api/comments', { threads: [thread] });
    await post(`/api/looks/${id}/settle`, { threadId: 't1' });
    expect((await submissions()).questions).toBe(0);
    await post('/api/review-submissions');
    expect(await output()).not.toContain('Still being designed');
    expect(await looks()).toEqual([]);
  });

  it('survives a relaunch, and asks an unanswered question again', async () => {
    await ask('why two?');
    await take();
    await stop();
    await launch();
    expect(await take()).toContain('why two?');
  });

  it('turns away a question with no text or place, and an answer to nothing', async () => {
    expect((await post('/api/looks', { body: 'hm' })).status).toBe(400);
    expect((await post('/api/looks', { file: 'a.ts', start: 1, end: 1 })).status).toBe(400);
    expect((await post('/api/looks/nope/answer', { body: 'hm' })).status).toBe(404);
    expect((await fetch(`${base}/api/look-around?file=../x&line=1`)).status).toBe(400);
  });
});
