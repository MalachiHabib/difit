import { describe, expect, it } from 'vitest';

import { parseWidgetFile, parseWidgetOptions } from './widgets';

describe('parseWidgetOptions', () => {
  it('accepts single objects and arrays across repeated flags', () => {
    const result = parseWidgetOptions([
      '{"type":"mermaid","title":"Contexts","source":"graph LR; A-->B"}',
      '[{"type":"mermaid","source":"sequenceDiagram\\nA->>B: hi"}]',
    ]);

    expect(result).toEqual([
      { type: 'mermaid', title: 'Contexts', source: 'graph LR; A-->B' },
      { type: 'mermaid', source: 'sequenceDiagram\nA->>B: hi' },
    ]);
  });

  it('rejects malformed JSON and missing fields', () => {
    expect(() => parseWidgetOptions(['not json'])).toThrow('Invalid --widget JSON');
    expect(() => parseWidgetOptions(['{"source":"x"}'])).toThrow('type');
    expect(() => parseWidgetOptions(['{"type":"mermaid"}'])).toThrow('source');
    expect(() => parseWidgetOptions(['{"type":"mermaid","source":"x","title":1}'])).toThrow(
      'title',
    );
  });

  it('reads .mmd files as raw Mermaid and other files as widget JSON', () => {
    expect(parseWidgetFile('map.mmd', 'flowchart LR\n  A-->B')).toEqual([
      {
        type: 'mermaid',
        source: 'flowchart LR\n  A-->B',
        file: { path: 'map.mmd', content: 'flowchart LR\n  A-->B' },
      },
    ]);
    expect(parseWidgetFile('w.json', '[{"type":"mermaid","source":"x"}]')).toEqual([
      { type: 'mermaid', source: 'x' },
    ]);
    expect(() => parseWidgetFile('empty.mermaid', '  ')).toThrow('empty');
  });

  it('reads .html files as plan pages titled by their <title>', () => {
    const source = '<html><head><title> Order changes </title></head><body>x</body></html>';
    expect(parseWidgetFile('plan.html', source)).toEqual([
      {
        type: 'html',
        title: 'Order changes',
        source,
        file: { path: 'plan.html', content: source },
      },
    ]);
    expect(parseWidgetFile('plan.htm', '<p>no title</p>')[0]).not.toHaveProperty('title');
    expect(() => parseWidgetFile('plan.html', ' ')).toThrow('HTML file is empty');
  });

  it('reads .md files as markdown pages titled by their first heading', () => {
    const source = 'Intro\n\n# Part 4 pseudocode\n\n```java\nport.publish(changed);\n```';
    expect(parseWidgetFile('design.md', source)).toEqual([
      {
        type: 'markdown',
        title: 'Part 4 pseudocode',
        source,
        file: { path: 'design.md', content: source },
      },
    ]);
    expect(parseWidgetFile('notes.markdown', '## only h2')[0]).not.toHaveProperty('title');
    expect(() => parseWidgetFile('empty.md', ' ')).toThrow('Markdown file is empty');
  });

  it('reads raw LikeC4 from .c4 and .likec4 files', () => {
    const source = 'model {\n  a = system "A"\n}';
    expect(parseWidgetFile('module-map.c4', source)).toEqual([
      { type: 'likec4', source, file: { path: 'module-map.c4', content: source } },
    ]);
    expect(parseWidgetFile('arch.likec4', source)[0]?.type).toBe('likec4');
    expect(
      parseWidgetFile('map.c4', "views {\n  view index {\n    title 'Module map'\n  }\n}")[0]
        ?.title,
    ).toBe('Module map');
    expect(() => parseWidgetFile('empty.c4', '\n')).toThrow('LikeC4 file is empty');
  });

  it('lifts a Mermaid front matter title into the widget title', () => {
    const source =
      '---\ntitle: "Billing flow"\nconfig:\n  look: classic\n---\nflowchart LR\n  A-->B';
    expect(parseWidgetFile('flow.mmd', source)).toEqual([
      {
        type: 'mermaid',
        title: 'Billing flow',
        source: '---\nconfig:\n  look: classic\n---\nflowchart LR\n  A-->B',
        file: { path: 'flow.mmd', content: source },
      },
    ]);
    expect(
      parseWidgetOptions([
        '{"type":"mermaid","title":"Mine","source":"---\\ntitle: X\\n---\\ngraph LR"}',
      ]),
    ).toEqual([{ type: 'mermaid', title: 'Mine', source: 'graph LR' }]);
  });
});
