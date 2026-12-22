import { describe, expect, it } from 'vitest';

import { isCodeView, parseCodeView } from './codeView.js';

describe('parseCodeView', () => {
  it('reads diff and file, in any case', () => {
    expect(parseCodeView('file')).toBe('file');
    expect(parseCodeView('Diff')).toBe('diff');
    expect(parseCodeView(' FILE ')).toBe('file');
  });

  it('rejects anything else', () => {
    expect(() => parseCodeView('split')).toThrow('--view must be one of diff, file, got "split"');
    expect(() => parseCodeView('')).toThrow();
  });
});

describe('isCodeView', () => {
  it('accepts only the two views', () => {
    expect(isCodeView('file')).toBe(true);
    expect(isCodeView('diff')).toBe(true);
    expect(isCodeView('unified')).toBe(false);
    expect(isCodeView(undefined)).toBe(false);
  });
});
