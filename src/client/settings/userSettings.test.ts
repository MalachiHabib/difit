import { waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { renderHook } from '../api/testing';

import { useClientSettings, saveClientSettings, resetClientSettingsForTests } from './userSettings';

describe('userSettings service', () => {
  let mockFetch: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    resetClientSettingsForTests();
    mockFetch = vi.fn<typeof fetch>();
    global.fetch = mockFetch as any;
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('useClientSettings', () => {
    it('returns the client settings object from the server', async () => {
      mockFetch.mockResolvedValue(
        new Response(JSON.stringify({ version: 1, client: { diffViewMode: 'split' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const { result } = renderHook(() => useClientSettings());
      await waitFor(() => expect(result.current).toEqual({ diffViewMode: 'split' }));
      expect(mockFetch.mock.calls[0]?.[0]).toBe('/api/user-settings');
    });

    it('caches the result so concurrent callers share one request', async () => {
      mockFetch.mockResolvedValue(
        new Response(JSON.stringify({ version: 1, client: {} }), {
          status: 200,
        }),
      );

      const { result } = renderHook(() => [useClientSettings(), useClientSettings()]);
      await waitFor(() => expect(result.current).toEqual([{}, {}]));
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('gives nothing when the server responds with an error', async () => {
      mockFetch.mockResolvedValue(new Response('nope', { status: 404 }));
      const { result } = renderHook(() => useClientSettings());
      await vi.advanceTimersByTimeAsync(50);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(result.current).toBeUndefined();
    });

    it('returns null when the response is not a settings payload', async () => {
      mockFetch.mockResolvedValue(new Response(JSON.stringify({ files: [] }), { status: 200 }));
      const { result } = renderHook(() => useClientSettings());
      await waitFor(() => expect(result.current).toBeNull());
    });
  });

  describe('saveClientSettings', () => {
    it('debounces rapid changes into a single merged PUT', async () => {
      mockFetch.mockResolvedValue(new Response('{}', { status: 200 }));

      saveClientSettings({ sidebarWidth: 300 });
      saveClientSettings({ sidebarWidth: 320 });
      saveClientSettings({ sidebarOpen: false });

      expect(mockFetch).not.toHaveBeenCalled();
      await vi.runAllTimersAsync();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith('/api/user-settings', {
        method: 'PUT',
        body: JSON.stringify({
          client: { sidebarWidth: 320, sidebarOpen: false },
        }),
      });
    });

    it('ignores network failures', async () => {
      mockFetch.mockRejectedValue(new TypeError('fetch failed'));

      saveClientSettings({ sidebarOpen: true });
      await expect(vi.runAllTimersAsync()).resolves.not.toThrow();
    });
  });
});
