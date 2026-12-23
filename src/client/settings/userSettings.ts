import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { type ClientSettings, settingsService } from '../api/settingsService';

function isPlainObject(value: unknown): value is ClientSettings {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function useClientSettings(version?: unknown): ClientSettings | null | undefined {
  return useQuery({
    queryKey: ['settings', version],
    queryFn: async () => {
      const { client } = await settingsService.get();
      return isPlainObject(client) ? { ...client, ...pendingPatch } : null;
    },
    staleTime: 0,
    gcTime: 0,
    meta: { isQuiet: true },
  }).data;
}

export function useFirstClientSettings(apply: (client: ClientSettings) => void): void {
  const client = useClientSettings();
  const hasApplied = useRef(false);
  const latestApply = useRef(apply);
  latestApply.current = apply;
  useEffect(() => {
    if (!client || hasApplied.current) return;
    hasApplied.current = true;
    latestApply.current(client);
  }, [client]);
}

const FLUSH_DELAY_MS = 300;

let pendingPatch: ClientSettings = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function saveClientSettings(patch: ClientSettings): void {
  Object.assign(pendingPatch, patch);
  if (flushTimer) {
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    const client = pendingPatch;
    pendingPatch = {};
    flushTimer = null;
    settingsService.save(client).catch(() => {});
  }, FLUSH_DELAY_MS);
}

export function hasUnsavedClientSetting(key: string): boolean {
  return key in pendingPatch;
}

export function resetClientSettingsForTests(): void {
  pendingPatch = {};
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}
