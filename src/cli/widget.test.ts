import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { checkWidgetFiles, loadWidgetFiles } from './widget';

const dir = mkdtempSync(join(tmpdir(), 'difit-widget-'));
const file = (name: string, content: string) => {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
};

describe('widget files', () => {
  it('loads many widgets across .mmd and JSON files', () => {
    const widgets = loadWidgetFiles([
      file('a.mmd', 'flowchart LR\n  A-->B'),
      file(
        'b.json',
        '[{"type":"mermaid","title":"One","source":"x"},{"type":"mermaid","source":"y"}]',
      ),
    ]);
    expect(widgets).toHaveLength(3);
    expect(widgets[0]?.file?.path).toBe(join(dir, 'a.mmd'));
  });

  it('names the file when it is missing or invalid', () => {
    expect(() => loadWidgetFiles([join(dir, 'nope.mmd')])).toThrow('nope.mmd: file not found');
    expect(() => loadWidgetFiles([file('bad.json', '{')])).toThrow(
      'bad.json: Invalid --widget JSON',
    );
  });

  it('passes valid diagrams, including class diagrams, and reports Mermaid syntax errors', async () => {
    const good = file(
      'good.mmd',
      'classDiagram\n  class Order {\n    +id: string\n  }\n  Order --> Line',
    );
    const bad = file(
      'bad-flow.json',
      '{"type":"mermaid","title":"Flow","source":"flowchart LR\\n  A-->"}',
    );

    expect(await checkWidgetFiles([good])).toEqual([]);

    const problems = await checkWidgetFiles([good, bad]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('bad-flow.json: widget "Flow": Parse error on line');
  }, 20_000);
});
