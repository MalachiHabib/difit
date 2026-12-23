import { resolve } from 'node:path';

import { subscribe } from '@parcel/watcher';
import { simpleGit } from 'simple-git';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DiffMode } from '../types/watch.js';

import { FileWatcherService } from './file-watcher.js';

vi.mock('@parcel/watcher', () => ({ subscribe: vi.fn() }));
vi.mock('simple-git', () => ({ simpleGit: vi.fn() }));

const REPO = resolve('/repo');

describe('FileWatcherService', () => {
  const onChange = vi.fn();
  const unsubscribe = vi.fn().mockResolvedValue(undefined);
  const watcher = new FileWatcherService();

  /** Starts watching, with git ignoring `ignored.txt` and the git folder at `gitDir`. */
  const start = async (mode: DiffMode, gitDir = '.git') => {
    vi.mocked(simpleGit).mockReturnValue({
      checkIgnore: vi.fn(async ([path]: string[]) => (path === 'ignored.txt' ? [path] : [])),
      revparse: vi.fn().mockResolvedValue(gitDir),
    } as unknown as ReturnType<typeof simpleGit>);
    await watcher.start(mode, REPO, onChange);
  };
  const watched = () => vi.mocked(subscribe).mock.calls.map(([path]) => path);
  /** Writes files under one watched folder, and says how often the change was reported. */
  const write = async (folder: string, ...paths: string[]) => {
    onChange.mockClear();
    const callback = vi.mocked(subscribe).mock.calls.find(([path]) => path === folder)?.[1];
    for (const path of paths) {
      await callback?.(null, [{ path: resolve(REPO, path), type: 'update' }]);
    }
    await vi.advanceTimersByTimeAsync(300);
    return onChange.mock.calls.length;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.mocked(subscribe).mockResolvedValue({ unsubscribe });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('watches the working tree and git for uncommitted changes, and nothing for two commits', async () => {
    await start(DiffMode.DOT);
    expect(watched()).toEqual([REPO, resolve(REPO, '.git')]);

    vi.mocked(subscribe).mockClear();
    await start(DiffMode.SPECIFIC);
    expect(watched()).toEqual([]);
  });

  it("watches a linked worktree's own git folder", async () => {
    await start(DiffMode.DEFAULT, '/main/.git/worktrees/feature');
    expect(watched()).toEqual([resolve('/main/.git/worktrees/feature')]);
  });

  it('reports a burst of saves once', async () => {
    await start(DiffMode.DOT);
    expect(await write(REPO, 'a.ts', 'b.ts', 'a.ts')).toBe(1);
  });

  it('leaves out ignored files and writes inside .git', async () => {
    await start(DiffMode.DOT);
    expect(await write(REPO, 'ignored.txt', '.git/reins.lock', 'node_modules/a/b.js')).toBe(0);
  });

  it('notices a new commit, and staging only when that is under review', async () => {
    const git = resolve(REPO, '.git');
    await start(DiffMode.DOT);
    expect(await write(git, '.git/index', '.git/objects/ab')).toBe(0);
    expect(await write(git, '.git/HEAD')).toBe(1);

    vi.mocked(subscribe).mockClear();
    await start(DiffMode.STAGED);
    expect(await write(git, '.git/index')).toBe(1);
  });

  it('stops watching', async () => {
    await start(DiffMode.DOT);
    unsubscribe.mockClear();
    await watcher.stop();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });
});
