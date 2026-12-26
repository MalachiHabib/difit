import { useRef } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';

import { SHORTCUT_SCOPE } from './shortcutScope';

const GO_TIMEOUT_MS = 1000;

export function useGoKeys(actions: Record<string, () => void>, enabled: boolean): void {
  const startedAt = useRef<number | null>(null);

  useHotkeys(
    '*',
    (event) => {
      if (event.key === 'Shift') return;
      const isAfterG =
        startedAt.current !== null && event.timeStamp - startedAt.current < GO_TIMEOUT_MS;
      startedAt.current = null;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const action = isAfterG ? actions[event.key] : undefined;
      if (action) action();
      else if (event.key === 'g') startedAt.current = event.timeStamp;
    },
    { enabled, scopes: SHORTCUT_SCOPE },
    [actions],
  );
}
