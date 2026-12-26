import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GitDiffParser } from './git-diff';

describe('GitDiffParser on a real repository', () => {
  let repo: string;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8', env, stdio: 'pipe' });
  const write = (path: string, content: string | Buffer) =>
    writeFileSync(join(repo, path), content);
  const commitAll = () => {
    git('add', '-A');
    git('commit', '-qm', 'change');
  };
  const changed = async (target = '.', base = 'HEAD') => {
    const { files } = await new GitDiffParser(repo).parseDiff({
      targetCommitish: target,
      baseCommitish: base,
    });
    return files.map(({ path, oldPath, status, additions, deletions }) => ({
      path,
      ...(oldPath ? { oldPath } : {}),
      status,
      lines: [additions, deletions],
    }));
  };

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'reins-git-diff-test-'));
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    write('start.txt', 'one\n');
    commitAll();
  });

  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it('shows files with spaces in their name that have no changed lines', async () => {
    write('my image.bin', Buffer.from([0, 1, 2]));
    write('run me.sh', 'echo\n');
    chmodSync(join(repo, 'run me.sh'), 0o644);
    commitAll();
    write('my image.bin', Buffer.from([0, 3, 4]));
    chmodSync(join(repo, 'run me.sh'), 0o755);
    write('new empty.txt', '');
    git('add', '-A');

    expect(await changed()).toEqual([
      { path: 'my image.bin', status: 'modified', lines: [0, 0] },
      { path: 'new empty.txt', status: 'added', lines: [0, 0] },
      { path: 'run me.sh', status: 'modified', lines: [0, 0] },
    ]);
  });

  it('keeps a real top-level folder named like a git prefix', async () => {
    mkdirSync(join(repo, 'a'));
    write('a/old.txt', 'one\ntwo\nthree\n');
    commitAll();
    git('mv', 'a/old.txt', 'a/new.txt');

    expect(await changed()).toEqual([
      { path: 'a/new.txt', oldPath: 'a/old.txt', status: 'renamed', lines: [0, 0] },
    ]);
  });

  it('ignores git config that changes how a patch is written', async () => {
    mkdirSync(join(repo, 'b'));
    write('b/x.txt', 'one\n');
    write('🎉.txt', 'one\n');
    commitAll();
    write('b/x.txt', 'two\n');
    write('🎉.txt', 'two\n');
    const expected = [
      { path: 'b/x.txt', status: 'modified', lines: [1, 1] },
      { path: '🎉.txt', status: 'modified', lines: [1, 1] },
    ];

    git('config', 'core.quotePath', 'false');
    git('config', 'diff.noprefix', 'true');
    expect(await changed()).toEqual(expected);
    git('config', 'diff.noprefix', 'false');
    git('config', 'diff.mnemonicPrefix', 'true');
    expect(await changed()).toEqual(expected);
  });

  it('shows a conflicted file among unstaged changes', async () => {
    git('checkout', '-qb', 'other');
    write('start.txt', 'theirs\n');
    commitAll();
    git('checkout', '-q', 'main');
    write('start.txt', 'ours\n');
    commitAll();
    expect(() => git('merge', 'other')).toThrow();

    expect(await changed('working', 'staged')).toEqual([
      { path: 'start.txt', status: 'modified', lines: [4, 0] },
    ]);
  });

  it('keeps a changed line that holds a carriage return before a patch header', async () => {
    write('start.txt', 'one\rdiff --git a/x b/x\n');

    expect(await changed()).toEqual([{ path: 'start.txt', status: 'modified', lines: [1, 1] }]);
  });

  it('does not count the format-patch signature as a deleted line', () => {
    write('start.txt', 'one\ntwo\n');
    commitAll();
    const patch = git('format-patch', '-1', '--stdout');

    const [file] = new GitDiffParser(repo).parseStdinDiff(patch).files;
    expect([file.additions, file.deletions]).toEqual([1, 0]);
  });
});
