import { useEffect } from 'react';

import { useAppearanceSettings } from './useAppearanceSettings';
import { usePageState } from '../page/usePageState';

/** The theme, font and other appearance settings, kept the same as in your other tabs. */
export function useSharedAppearance() {
  const { applyRemoteSettings, ...appearance } = useAppearanceSettings();
  const saved = JSON.stringify(usePageState().state?.appearance);
  useEffect(() => {
    if (saved) applyRemoteSettings(JSON.parse(saved));
  }, [saved, applyRemoteSettings]);
  return appearance;
}
