import { useCallback, useEffect, useMemo, useState } from 'react';

import type { DiffResponse } from '../../types/diff';
import { saveClientSettings, useClientSettings } from '../settings/userSettings';
import { filterNoise, type NoiseFilterResult } from './noiseFilter';

export type NoiseFilter = NoiseFilterResult & {
  hideImports: boolean;
  setHideImports: (hide: boolean) => void;
  hidden: string[];
};

const hidesImports = (noise: unknown) =>
  (noise as { hideImports?: unknown } | undefined)?.hideImports === true;

export function useNoiseFilter(
  rawDiff: DiffResponse | null,
  hidden: string[],
  version: unknown,
): NoiseFilter {
  const [hideImports, setHideImports] = useState(false);
  const client = useClientSettings(version);
  useEffect(() => {
    if (client) setHideImports(hidesImports(client.noise));
  }, [client]);

  const changeHideImports = useCallback((hide: boolean) => {
    setHideImports(hide);
    saveClientSettings({ noise: { hideImports: hide } });
  }, []);

  const result = useMemo(
    () => filterNoise(rawDiff, { hideImports, hidden }),
    [rawDiff, hideImports, hidden],
  );
  return { ...result, hideImports, setHideImports: changeHideImports, hidden };
}
