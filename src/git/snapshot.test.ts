import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GitDiffParser } from './git-diff';
import { changedLines, patchBetween, snapshotWorkingTree } from './snapshot';

const changesIn = (patch: string) => changedLines(new GitDiffParser().parseStdinDiff(patch).files);

describe('changedLines', () => {
  it('reads the new-side lines each hunk touched', () => {
    const patch = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,3 +1,4 @@',
      ' one',
      '-two',
      '+TWO',
      '+three',
      ' four',
      '@@ -10,3 +11,2 @@',
      ' ten',
      '-eleven',
      ' twelve',
    ].join('\n');

    expect(changesIn(patch)).toEqual([
      {
        path: 'src/a.ts',
        ranges: [
          { start: 2, end: 3 },
          { start: 12, end: 12 },
        ],
        added: 2,
        removed: 2,
      },
    ]);
  });
});

describe('snapshotWorkingTree', () => {
  let repo: string;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'reins-snapshot-test-'));
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    writeFileSync(join(repo, 'a.txt'), 'one\n');
    git('add', '.');
    git('commit', '-qm', 'init');
  });

  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it('records edits and new files without touching the index', () => {
    const before = snapshotWorkingTree(repo);
    writeFileSync(join(repo, 'a.txt'), 'one\ntwo\n');
    writeFileSync(join(repo, 'b.txt'), 'new\n');
    const after = snapshotWorkingTree(repo);

    expect(before).toBeDefined();
    const changes = changesIn(patchBetween(repo, before!, after!));
    expect(changes.map((change) => change.path).sort()).toEqual(['a.txt', 'b.txt']);
    expect(git('status', '--porcelain', 'b.txt')).toBe('?? b.txt');
  });

  it('counts changed lines that look like patch headers', () => {
    writeFileSync(join(repo, 'a.sql'), '-- old\nselect 1;\n');
    const before = snapshotWorkingTree(repo);
    writeFileSync(join(repo, 'a.sql'), '++ new\nselect 1;\n');
    const after = snapshotWorkingTree(repo);

    expect(changesIn(patchBetween(repo, before!, after!))).toEqual([
      { path: 'a.sql', ranges: [{ start: 1, end: 1 }], added: 1, removed: 1 },
    ]);
  });

  it('names files with spaces and accents as they are on disk', () => {
    const before = snapshotWorkingTree(repo);
    writeFileSync(join(repo, 'my file.txt'), 'new\n');
    writeFileSync(join(repo, 'é.txt'), 'new\n');
    const after = snapshotWorkingTree(repo);

    const changes = changesIn(patchBetween(repo, before!, after!));
    expect(changes.map(({ path }) => path).sort()).toEqual(['my file.txt', 'é.txt']);
  });

  it('returns a patch over 64 MB whole', () => {
    const before = snapshotWorkingTree(repo);
    writeFileSync(join(repo, 'big.txt'), `${'x'.repeat(1023)}\n`.repeat(66 * 1024));
    const after = snapshotWorkingTree(repo);

    expect(patchBetween(repo, before!, after!).length).toBeGreaterThan(64 * 1024 * 1024);
  });
});
