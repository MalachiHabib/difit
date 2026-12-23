import { createContext, useCallback, useContext, useEffect, useRef } from 'react';

import type { ServerEvent, WatchEvent } from '../../types/watch';

/** Sent by the page itself: the connection is back, and anything may have changed meanwhile. */
type ReconnectedEvent = { type: 'reconnected' };

type LiveEvent = ServerEvent | WatchEvent | ReconnectedEvent;
type Listener = (event: LiveEvent) => void;
type Subscribe = (listener: Listener) => () => void;

const LiveEventsContext = createContext<Subscribe>(() => () => {});
export const LiveEventsProvider = LiveEventsContext.Provider;

/**
 * Connects the page to the server's live events, and to those of the review it shows. A page keeps
 * one connection for everything: a browser allows six per address, across all its tabs.
 */
export function useLiveConnection(reviewId: string | undefined): Subscribe {
  const listeners = useRef(new Set<Listener>());

  useEffect(() => {
    const query = reviewId ? `?review=${encodeURIComponent(reviewId)}` : '';
    // The browser reconnects by itself when the server restarts.
    const source = new EventSource(`/api/events${query}`);
    const notify = (event: LiveEvent) => {
      for (const listener of listeners.current) listener(event);
    };
    let hasConnected = false;
    source.onopen = () => {
      if (hasConnected) notify({ type: 'reconnected' });
      hasConnected = true;
    };
    source.onmessage = (message) => notify(JSON.parse(message.data as string) as LiveEvent);
    return () => source.close();
  }, [reviewId]);

  return useCallback((listener) => {
    listeners.current.add(listener);
    return () => listeners.current.delete(listener);
  }, []);
}

/** Calls back with each live event the page gets. */
export function useLiveEvents(listener: Listener): void {
  const subscribe = useContext(LiveEventsContext);
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => subscribe((event) => latest.current(event)), [subscribe]);
}
