import { describe, expect, it } from 'vitest';

import { splitSnippets } from './snippets';

describe('splitSnippets', () => {
  it('draws a line that is only a place in the code', () => {
    expect(splitSnippets('Here:\n`src/a.ts:4-9`\nand src/b.ts:L2')).toEqual([
      { type: 'text', content: 'Here:' },
      { type: 'code', file: 'src/a.ts', start: 4, end: 9 },
      { type: 'text', content: 'and src/b.ts:L2' },
    ]);
  });

  it('takes one line', () => {
    expect(splitSnippets('src/a.ts:L4')).toEqual([
      { type: 'code', file: 'src/a.ts', start: 4, end: 4 },
    ]);
  });

  it('leaves fenced blocks whole', () => {
    const body = '```\nsrc/a.ts:4\n```';
    expect(splitSnippets(body)).toEqual([{ type: 'text', content: body }]);
  });
});
