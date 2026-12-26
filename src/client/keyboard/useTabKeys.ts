import { useHotkeys } from 'react-hotkeys-hook';

import { SHORTCUT_SCOPE } from './shortcutScope';
import { useGoKeys } from './useGoKeys';

export function stepTab<Tab>(tabs: readonly Tab[], current: Tab, offset: 1 | -1): Tab {
  const index = tabs.indexOf(current) + offset;
  return tabs[(index + tabs.length) % tabs.length] ?? current;
}

export function useTabKeys<Tab>({
  tabs,
  current,
  onChange,
  enabled,
}: {
  tabs: readonly Tab[];
  current: Tab;
  onChange: (tab: Tab) => void;
  enabled: boolean;
}): void {
  const next = () => onChange(stepTab(tabs, current, 1));
  const previous = () => onChange(stepTab(tabs, current, -1));
  const options = { enabled, scopes: SHORTCUT_SCOPE, preventDefault: true };

  useHotkeys('mod+shift+bracketright', next, options);
  useHotkeys('mod+shift+bracketleft', previous, options);
  useGoKeys({ t: next, T: previous }, enabled);
}
