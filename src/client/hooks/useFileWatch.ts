import { useCallback, useRef, useState } from 'react';

import { useLiveEvents } from './useLiveEvents';

type FileWatchHandlers = {
  onReload: () => Promise<void>;
  onCommentsChanged: () => Promise<void>;
  onNoiseChanged: () => void;
  onCommitChanged: () => void;
  onLooksChanged: () => void;
};

/** Follows the review's live events. `shouldReload` says the diff on screen is out of date. */
export function useFileWatch(handlers: FileWatchHandlers): {
  shouldReload: boolean;
  reload: () => Promise<void>;
} {
  const [shouldReload, setShouldReload] = useState(false);
  const isReloading = useRef(false);

  useLiveEvents((event) => {
    switch (event.type) {
      case 'reconnected':
        setShouldReload(true);
        void handlers.onCommentsChanged();
        handlers.onNoiseChanged();
        handlers.onCommitChanged();
        handlers.onLooksChanged();
        break;
      case 'reload':
        setShouldReload(true);
        break;
      case 'error':
        console.error('File watch error:', event.message);
        break;
      case 'commentsChanged':
        void handlers.onCommentsChanged();
        break;
      case 'noiseChanged':
        handlers.onNoiseChanged();
        break;
      case 'commitChanged':
        handlers.onCommitChanged();
        break;
      case 'looksChanged':
        handlers.onLooksChanged();
        break;
    }
  });

  const { onReload } = handlers;
  const reload = useCallback(async () => {
    if (isReloading.current) return;
    isReloading.current = true;
    // Cleared first, so a change that lands during the reload asks for another one.
    setShouldReload(false);
    try {
      await onReload();
    } catch (error) {
      console.error('Reload failed:', error);
    } finally {
      isReloading.current = false;
    }
  }, [onReload]);

  return { shouldReload, reload };
}
