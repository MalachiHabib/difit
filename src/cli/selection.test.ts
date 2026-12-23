import { describe, expect, it } from 'vitest';

import { DiffMode } from '../types/watch.js';

import { determineDiffMode, resolveDiffSelection } from './selection.js';

describe('resolveDiffSelection', () => {
  it.each([
    ['HEAD', undefined, 'HEAD^'],
    ['main', undefined, 'main^'],
    ['main', 'develop', 'develop'],
    ['working', undefined, 'staged'],
    ['staged', undefined, 'HEAD'],
    ['.', undefined, 'HEAD'],
    ['.', 'main', 'main'],
  ])('compares %s with %s from %s', (target, compareWith, base) => {
    expect(resolveDiffSelection(target, compareWith)).toEqual({
      targetCommitish: target,
      baseCommitish: base,
    });
  });

  it('keeps --merge-base', () => {
    expect(resolveDiffSelection('.', 'origin/main', true)).toEqual({
      targetCommitish: '.',
      baseCommitish: 'origin/main',
      baseMode: 'merge-base',
    });
  });
});

describe('determineDiffMode', () => {
  it.each([
    ['HEAD', undefined, DiffMode.DEFAULT],
    ['HEAD', 'main', DiffMode.DEFAULT],
    ['working', undefined, DiffMode.WORKING],
    ['staged', undefined, DiffMode.STAGED],
    ['.', undefined, DiffMode.DOT],
    ['.', 'main', DiffMode.DOT],
    ['feature', 'main', DiffMode.SPECIFIC],
  ])('watches %s against %s as %s', (target, compareWith, mode) => {
    expect(determineDiffMode(resolveDiffSelection(target, compareWith), compareWith)).toBe(mode);
  });
});
