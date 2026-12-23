import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseChanges, patchBetween, snapshotWorkingTree } from './snapshot';

describe('parseChanges', () => {
  it('reads the new-side lines each hunk touched', () => {
    const patch = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,4 +1,5 @@',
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

    expect(parseChanges(patch)).toEqual([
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
  // Inside a git hook these point at the real repository; the test must not touch it.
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
    const changes = parseChanges(patchBetween(repo, before!, after!));
    expect(changes.map((change) => change.path).sort()).toEqual(['a.txt', 'b.txt']);
    // b.txt stays untracked: the snapshot used its own copy of the index.
    expect(git('status', '--porcelain', 'b.txt')).toBe('?? b.txt');
  });
});
