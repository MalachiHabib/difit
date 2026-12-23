import { useEffect } from 'react';

import { useAppearanceSettings } from './useAppearanceSettings';
import { usePageState } from '../page/usePageState';

export function useSharedAppearance() {
  const { applyRemoteSettings, ...appearance } = useAppearanceSettings();
  const saved = JSON.stringify(usePageState().state?.appearance);
  useEffect(() => {
    if (saved) applyRemoteSettings(JSON.parse(saved));
  }, [saved, applyRemoteSettings]);
  return appearance;
}
