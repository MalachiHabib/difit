import { useCallback, useEffect, useMemo, useState } from 'react';

import type { DiffResponse } from '../../types/diff';
import { fetchClientSettings, saveClientSettings } from '../services/userSettings';
import {
  DEFAULT_NOISE_SETTINGS,
  filterNoise,
  type NoiseFilterResult,
  type NoiseSettings,
} from '../utils/noiseFilter';

export type NoiseFilter = NoiseFilterResult & {
  hideImports: boolean;
  hiddenPaths: string[];
  setHideImports: (hide: boolean) => void;
  setHiddenPaths: (patterns: string[]) => void;
  /** Reads the saved noise settings again. */
  reload: () => void;
};

function parseNoiseSettings(value: unknown): NoiseSettings {
  if (typeof value !== 'object' || value === null) return DEFAULT_NOISE_SETTINGS;
  const { hideImports, hiddenPaths } = value as Partial<NoiseSettings>;
  return {
    hideImports: hideImports === true,
    hiddenPaths: typeof hiddenPaths === 'object' && hiddenPaths !== null ? hiddenPaths : {},
  };
}

/** Filters noise out of a diff with the user's saved noise settings. */
export function useNoiseFilter(rawDiff: DiffResponse | null): NoiseFilter {
  const [settings, setSettings] = useState<NoiseSettings>(DEFAULT_NOISE_SETTINGS);
  const repositoryId = rawDiff?.sharedRepositoryId ?? rawDiff?.repositoryId ?? '';

  const reload = useCallback(() => {
    void fetchClientSettings().then((client) => {
      if (client) setSettings(parseNoiseSettings(client.noise));
    });
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const update = useCallback((next: (current: NoiseSettings) => NoiseSettings) => {
    setSettings((current) => {
      const updated = next(current);
      saveClientSettings({ noise: updated });
      return updated;
    });
  }, []);

  const setHideImports = useCallback(
    (hideImports: boolean) => update((current) => ({ ...current, hideImports })),
    [update],
  );

  const setHiddenPaths = useCallback(
    (patterns: string[]) =>
      update((current) => ({
        ...current,
        hiddenPaths: { ...current.hiddenPaths, [repositoryId]: patterns },
      })),
    [update, repositoryId],
  );

  const result = useMemo(() => filterNoise(rawDiff, settings), [rawDiff, settings]);

  return {
    ...result,
    hideImports: settings.hideImports,
    hiddenPaths: settings.hiddenPaths[repositoryId] ?? [],
    setHideImports,
    setHiddenPaths,
    reload,
  };
}
