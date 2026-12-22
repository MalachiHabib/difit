import type { CodeView } from '../types/diff.js';

const CODE_VIEWS: readonly CodeView[] = ['diff', 'file'];

export function isCodeView(value: unknown): value is CodeView {
  return value === 'diff' || value === 'file';
}

/** Reads `--view`. Throws on anything but `diff` or `file`. */
export function parseCodeView(value: string): CodeView {
  const view = value.trim().toLowerCase();
  if (!isCodeView(view)) {
    throw new Error(`--view must be one of ${CODE_VIEWS.join(', ')}, got "${value}"`);
  }
  return view;
}
