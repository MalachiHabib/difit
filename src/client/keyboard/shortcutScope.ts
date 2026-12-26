import { useEffect } from 'react';
import { useHotkeysContext } from 'react-hotkeys-hook';

export const SHORTCUT_SCOPE = 'navigation';

export function usePauseShortcuts(isPaused: boolean): void {
  const { enableScope, disableScope } = useHotkeysContext();
  useEffect(() => {
    if (!isPaused) return;
    disableScope(SHORTCUT_SCOPE);
    return () => enableScope(SHORTCUT_SCOPE);
  }, [isPaused, enableScope, disableScope]);
}

export function useAreShortcutsOn(): boolean {
  return useHotkeysContext().activeScopes.includes(SHORTCUT_SCOPE);
}

export const hasCommandKey = (event: KeyboardEvent): boolean =>
  event.metaKey || (event.ctrlKey && !event.altKey);
