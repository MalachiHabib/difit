import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useFileWatch } from './useFileWatch';
import { LiveEventsProvider } from './useLiveEvents';

function setup(onReload = vi.fn().mockResolvedValue(undefined)) {
  let send: (event: { type: string }) => void = () => {};
  const handlers = {
    onReload,
    onCommentsChanged: vi.fn().mockResolvedValue(undefined),
    onNoiseChanged: vi.fn(),
    onCommitChanged: vi.fn(),
    onLooksChanged: vi.fn(),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <LiveEventsProvider
      value={(listener) => {
        send = listener as typeof send;
        return () => {};
      }}
    >
      {children}
    </LiveEventsProvider>
  );
  const { result } = renderHook(() => useFileWatch(handlers), { wrapper });
  return { result, handlers, send: (type: string) => act(() => send({ type })) };
}

describe('useFileWatch', () => {
  it('asks for a reload when files change, until it has reloaded', async () => {
    const { result, handlers, send } = setup();
    expect(result.current.shouldReload).toBe(false);

    send('reload');
    expect(result.current.shouldReload).toBe(true);

    await act(() => result.current.reload());
    expect(handlers.onReload).toHaveBeenCalledOnce();
    expect(result.current.shouldReload).toBe(false);
  });

  it('asks again when files change during a reload, and never reloads twice at once', async () => {
    let finish = () => {};
    const { result, handlers, send } = setup(
      vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    );
    send('reload');
    let first = Promise.resolve();
    act(() => {
      first = result.current.reload();
      void result.current.reload();
    });
    send('reload');
    await act(async () => {
      finish();
      await first;
    });

    expect(handlers.onReload).toHaveBeenCalledOnce();
    expect(result.current.shouldReload).toBe(true);
  });

  it('reads everything again after the connection was down', () => {
    const { result, handlers, send } = setup();
    send('reconnected');

    expect(result.current.shouldReload).toBe(true);
    expect(handlers.onCommentsChanged).toHaveBeenCalledOnce();
    expect(handlers.onNoiseChanged).toHaveBeenCalledOnce();
    expect(handlers.onCommitChanged).toHaveBeenCalledOnce();
    expect(handlers.onLooksChanged).toHaveBeenCalledOnce();
  });
});
