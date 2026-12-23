import { useState, useEffect, useCallback, useMemo } from 'react';

import { type AppearanceSettings, DEFAULT_APPEARANCE_SETTINGS } from './appearanceSettings';
import {
  hasUnsavedClientSetting,
  saveClientSettings,
  useFirstClientSettings,
} from './userSettings';
import { normalizeAutoViewedPatterns } from '../diff/autoViewedPatterns';
import {
  APPEARANCE_STORAGE_KEY,
  applyResolvedTheme,
  resolveThemePreference,
  type ColorVisionMode,
  type Palette,
  type ResolvedTheme,
} from './appearanceTheme';
import { getDefaultSyntaxTheme, isSyntaxThemeForResolvedTheme } from '../syntax/themeLoader';

const APPEARANCE_SETTINGS_KEY = 'appearance';

const normalizeStoredSettings = (raw: unknown): AppearanceSettings | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const parsed = raw as Partial<AppearanceSettings> & {
    autoViewedPatterns?: unknown;
  };

  return {
    ...DEFAULT_APPEARANCE_SETTINGS,
    ...parsed,
    autoViewedPatterns: normalizeAutoViewedPatterns(parsed.autoViewedPatterns),
  };
};

const cacheSettings = (settings: AppearanceSettings) => {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn('Failed to save appearance settings to localStorage:', error);
  }
};

interface UseAppearanceSettingsReturn {
  settings: AppearanceSettings;
  updateSettings: (newSettings: AppearanceSettings) => void;
  applyRemoteSettings: (appearance: unknown) => void;
}

export function useAppearanceSettings(): UseAppearanceSettingsReturn {
  const [settings, setSettings] = useState<AppearanceSettings>(() => {
    try {
      const stored = localStorage.getItem(APPEARANCE_STORAGE_KEY);
      if (stored) {
        const normalized = normalizeStoredSettings(JSON.parse(stored));
        if (normalized) {
          return normalized;
        }
      }
    } catch (error) {
      console.warn('Failed to load appearance settings from localStorage:', error);
    }
    return DEFAULT_APPEARANCE_SETTINGS;
  });

  useFirstClientSettings((client) => {
    const remote = normalizeStoredSettings(client[APPEARANCE_SETTINGS_KEY]);
    if (remote) {
      setSettings(remote);
      cacheSettings(remote);
      return;
    }

    let hasLocalSettings = false;
    try {
      hasLocalSettings = localStorage.getItem(APPEARANCE_STORAGE_KEY) !== null;
    } catch {}
    if (hasLocalSettings) {
      saveClientSettings({ [APPEARANCE_SETTINGS_KEY]: settings });
    }
  });

  const applyTheme = useCallback(
    (theme: 'light' | 'dark', colorVision: ColorVisionMode, palette: Palette) => {
      applyResolvedTheme(theme, colorVision, palette);
    },
    [],
  );

  const saveSettings = useCallback((newSettings: AppearanceSettings) => {
    cacheSettings(newSettings);
    saveClientSettings({ [APPEARANCE_SETTINGS_KEY]: newSettings });
  }, []);

  const getSettingsForResolvedTheme = useCallback(
    (currentSettings: AppearanceSettings, resolvedTheme: ResolvedTheme) => {
      if (isSyntaxThemeForResolvedTheme(currentSettings.syntaxTheme, resolvedTheme)) {
        return currentSettings;
      }

      return {
        ...currentSettings,
        syntaxTheme: getDefaultSyntaxTheme(resolvedTheme, currentSettings.palette),
      };
    },
    [],
  );

  useEffect(() => {
    const root = document.documentElement;

    root.style.setProperty('--app-font-size', `${settings.fontSize}px`);

    root.style.setProperty('--app-font-family', settings.fontFamily);

    const colorVision = settings.colorVision ?? 'normal';
    const applyResolvedAppearance = (resolvedTheme: ResolvedTheme) => {
      applyTheme(resolvedTheme, colorVision, settings.palette);

      const nextSettings = getSettingsForResolvedTheme(settings, resolvedTheme);
      if (nextSettings !== settings) {
        setSettings(nextSettings);
        cacheSettings(nextSettings);
      }
    };

    if (settings.theme === 'auto') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      applyResolvedAppearance(
        resolveThemePreference('auto', mediaQuery.matches ? 'dark' : 'light'),
      );

      const handleChange = (e: MediaQueryListEvent) => {
        applyResolvedAppearance(resolveThemePreference('auto', e.matches ? 'dark' : 'light'));
      };

      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    } else {
      applyResolvedAppearance(settings.theme);
      return undefined;
    }
  }, [settings, applyTheme, getSettingsForResolvedTheme]);

  const updateSettings = useCallback(
    (newSettings: AppearanceSettings) => {
      setSettings(newSettings);
      saveSettings(newSettings);
    },
    [saveSettings],
  );

  const applyRemoteSettings = useCallback((appearance: unknown) => {
    const remote = normalizeStoredSettings(appearance);
    if (!remote || hasUnsavedClientSetting(APPEARANCE_SETTINGS_KEY)) return;
    setSettings(remote);
    cacheSettings(remote);
  }, []);

  return useMemo(
    () => ({ settings, updateSettings, applyRemoteSettings }),
    [settings, updateSettings, applyRemoteSettings],
  );
}
