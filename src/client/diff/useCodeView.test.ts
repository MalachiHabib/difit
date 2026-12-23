import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook } from '../api/testing';
import type { CodeView } from '../../types/diff';
import { resetClientSettingsForTests } from '../settings/userSettings';

import { useCodeView } from './useCodeView';

const serveClientSettings = (client: Record<string, unknown>) => {
  vi.mocked(fetch).mockImplementation((input) =>
    Promise.resolve(
      String(input).includes('/api/user-settings')
        ? new Response(JSON.stringify({ version: 1, client }))
        : new Response(null, { status: 404 }),
    ),
  );
};

describe('useCodeView', () => {
  beforeEach(() => {
    localStorage.clear();
    resetClientSettingsForTests();
    serveClientSettings({});
  });

  it('shows diffs until the reviewer picks File', () => {
    const { result } = renderHook(() => useCodeView(undefined));
    expect(result.current.view).toBe('diff');
    expect(result.current.viewOf('a.ts')).toBe('diff');
  });

  it('remembers File for every file', () => {
    const { result } = renderHook(() => useCodeView(undefined));
    act(() => result.current.setView('file'));
    expect(result.current.viewOf('a.ts')).toBe('file');
    expect(localStorage.getItem('reins.codeView')).toBe('file');
  });

  it('takes the saved choice from the server settings', async () => {
    serveClientSettings({ codeView: 'file' });
    const { result } = renderHook(() => useCodeView(undefined));
    await waitFor(() => expect(result.current.view).toBe('file'));
  });

  it('opens in the launch view over the saved choice, without saving it', async () => {
    serveClientSettings({ codeView: 'diff' });
    localStorage.setItem('reins.codeView', 'diff');
    const { result, rerender } = renderHook(({ launch }) => useCodeView(launch), {
      initialProps: { launch: undefined as CodeView | undefined },
    });
    rerender({ launch: 'file' });
    expect(result.current.view).toBe('file');
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.view).toBe('file');
    expect(localStorage.getItem('reins.codeView')).toBe('diff');
  });

  it('switches one file alone, and a choice for every file clears that', () => {
    const { result } = renderHook(() => useCodeView(undefined));
    act(() => result.current.toggleFile('docs/a.md'));
    expect(result.current.viewOf('docs/a.md')).toBe('file');
    expect(result.current.viewOf('src/b.ts')).toBe('diff');

    act(() => result.current.toggleFile('docs/a.md'));
    expect(result.current.viewOf('docs/a.md')).toBe('diff');

    act(() => result.current.toggleFile('docs/a.md'));
    act(() => result.current.setView('diff'));
    expect(result.current.viewOf('docs/a.md')).toBe('diff');
  });
});
