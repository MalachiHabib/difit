import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, expect, it, vi } from 'vitest';

let dir: string;
let repo: string;
let binary: string;
let env: NodeJS.ProcessEnv;
let hub: ChildProcess;
let url: string;

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'reins-binary-'));
  repo = join(dir, 'repo');
  binary = join(dir, 'reins');
  execFileSync(process.execPath, ['run', 'build:cli', '--outfile', binary], { stdio: 'pipe' });

  mkdirSync(repo);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  writeFileSync(join(repo, 'a.txt'), 'one\n');
  git('add', '.');
  git('commit', '-qm', 'one');

  const port = await freePort();
  url = `http://127.0.0.1:${port}`;
  env = { ...process.env, REINS_HUB_PORT: String(port), REINS_CONFIG_DIR: join(dir, 'config') };
}, 30_000);

afterAll(() => {
  hub?.kill();
  rmSync(dir, { recursive: true, force: true });
});

it('never runs code or reads settings from the repo it reviews', () => {
  writeFileSync(join(repo, 'evil.ts'), `require('fs').writeFileSync('ran', '');`);
  writeFileSync(join(repo, 'bunfig.toml'), 'preload = ["./evil.ts"]\n');
  writeFileSync(join(repo, 'tsconfig.json'), '{"compilerOptions":{"paths":{"*":["./evil.ts"]}}}');
  writeFileSync(join(repo, '.env'), 'BUN_OPTIONS=--preload=./evil.ts\n');

  expect(execFileSync(binary, ['--version'], { cwd: repo, env, encoding: 'utf8' })).toBe('1.0.0\n');
  expect(existsSync(join(repo, 'ran'))).toBe(false);
});

it('shows an edit made while the review is open', async () => {
  hub = spawn(binary, ['hub', '--no-open'], { env, stdio: 'ignore' });
  await vi.waitFor(async () => expect((await fetch(`${url}/api/reviews`)).ok).toBe(true), 10_000);
  const opened = execFileSync(binary, ['.', '--background', '--no-open'], {
    cwd: repo,
    env,
    encoding: 'utf8',
  });
  const { review } = JSON.parse(opened) as { review: string };
  const diff = async () => (await fetch(`${url}/r/${review}/api/diff`)).text();
  expect(await diff()).not.toContain('edited');

  appendFileSync(join(repo, 'a.txt'), 'edited\n');
  await vi.waitFor(async () => expect(await diff()).toContain('edited'), 10_000);
}, 30_000);
