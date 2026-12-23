import { describe, expect, it } from 'vitest';

import { blobPath } from './blobPath';

describe('blobPath', () => {
  it('keeps characters that mean something in a URL inside the file name and ref', () => {
    const url = new URL(blobPath('img/icon #1?.png', 'feat/a&b#c'), 'http://localhost');

    expect(decodeURIComponent(url.pathname)).toBe('/api/blob/img/icon #1?.png');
    expect(url.searchParams.get('ref')).toBe('feat/a&b#c');
    expect(url.hash).toBe('');
  });
});
