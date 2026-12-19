import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { readFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { enclosing, lookAround } from './lookAround.js';

describe('enclosing', () => {
  const ts = [
    'export async function load(',
    '  id: string,',
    ') {',
    '  const rows = await run({',
    '    id,',
    '  });',
    '  return rows;',
    '}',
    '',
    'const after = 1;',
  ];

  it('gives the function, not a local value inside it', () => {
    expect(enclosing(ts, 5)).toMatchObject({ name: 'load', start: 1, end: 8 });
  });

  it('goes by indentation in a language without braces', () => {
    const py = ['class Cart:', '    def total(self):', '        return 1', '', 'x = Cart()'];
    expect(enclosing(py, 3)).toMatchObject({ name: 'total', start: 2, end: 3 });
    expect(enclosing(py, 5)).toBeUndefined();
  });

  it('finds a Java method', () => {
    const java = [
      'public class OrderService {',
      '    public Order find(UUID id) {',
      '        if (id == null) {',
      '            return null;',
      '        }',
      '        return repository.findById(id);',
      '    }',
      '}',
    ];
    expect(enclosing(java, 4)).toMatchObject({ name: 'find', start: 2, end: 7 });
  });
});

describe('lookAround', () => {
  let repo: string;
  // Inside a git hook these point at the real repository; the test must not touch it.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  };
  const look = (file: string, line: number, name?: string) =>
    lookAround({
      repoPath: repo,
      ref: undefined,
      read: (from) => readFile(join(repo, from), 'utf8'),
      file,
      line,
      name,
    });

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'difit-look-'));
    execFileSync('git', ['init', '-q', repo], { env });
    write('src/db.ts', 'export function query(sql: string) {\n  return sql;\n}\n');
    write(
      'src/orders.ts',
      "import { query } from './db';\n\nexport function findOrder(id: string) {\n  return query(id);\n}\n",
    );
    write(
      'src/routes.ts',
      "import { findOrder } from './orders';\n\nexport function getOrder(id: string) {\n  return findOrder(id);\n}\n",
    );
    write('src/other/thing.ts', 'const query = 1;\nexport const findOrder = () => 2;\n');
    write('README.md', 'findOrder does things\n');
  });
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it('finds what uses a function and what it uses, in the files that go together', async () => {
    expect(await look('src/orders.ts', 4)).toEqual({
      file: 'src/orders.ts',
      start: 3,
      end: 5,
      name: 'findOrder',
      usedBy: [{ file: 'src/routes.ts', line: 4, name: 'getOrder' }],
      uses: [{ file: 'src/db.ts', line: 1, name: 'query' }],
    });
  });

  it('finds the function again by name after its lines moved', async () => {
    write('src/orders.ts', `\n\n\n\n\n\n${'export function findOrder() {\n  return 1;\n}\n'}`);
    expect(await look('src/orders.ts', 4, 'findOrder')).toMatchObject({ start: 7, end: 9 });
  });

  it('gives the lines around a place that is in nothing', async () => {
    const around = await look('README.md', 1);
    expect(around.name).toBeUndefined();
    expect(around).toMatchObject({ start: 1, usedBy: [] });
  });
});
