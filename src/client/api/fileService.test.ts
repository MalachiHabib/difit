import { describe, expect, it } from 'vitest';

import { fileService } from './fileService';

describe('fileService', () => {
  it('keeps characters that mean something in a URL inside the file name and ref', () => {
    const url = new URL(
      fileService.url('/r/abc', 'img/icon #1?.png', 'feat/a&b#c'),
      'http://localhost',
    );

    expect(decodeURIComponent(url.pathname)).toBe('/r/abc/api/blob/img/icon #1?.png');
    expect(url.searchParams.get('ref')).toBe('feat/a&b#c');
    expect(url.hash).toBe('');
  });
});
