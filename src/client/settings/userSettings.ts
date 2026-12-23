// Client access to the server-persisted user settings (~/.reins/config.json).
// localStorage stays as the synchronous cache and as the only store when no
// API server is available (e.g. the static demo site).

import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { type ClientSettings, settingsService } from '../api/settingsService';

function isPlainObject(value: unknown): value is ClientSettings {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The settings kept on the server, read again when `version` changes. Undefined until they arrive,
 * and null when there are none to read.
 */
export function useClientSettings(version?: unknown): ClientSettings | null | undefined {
  return useQuery({
    queryKey: ['settings', version],
    queryFn: async () => {
      const { client } = await settingsService.get();
      // A change made here may not have reached the server yet.
      return isPlainObject(client) ? { ...client, ...pendingPatch } : null;
    },
    // They can change at any time, so only callers at the same moment share an answer.
    staleTime: 0,
    gcTime: 0,
    // Without them, the ones in localStorage do.
    meta: { isQuiet: true },
  }).data;
}

/** Calls `apply` once, with the settings as the server first gives them. */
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

// Fire-and-forget: batches rapid changes (e.g. sidebar drag) into one PUT.
export function saveClientSettings(patch: ClientSettings): void {
  Object.assign(pendingPatch, patch);
  if (flushTimer) {
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    const client = pendingPatch;
    pendingPatch = {};
    flushTimer = null;
    // Persisting settings is best-effort; localStorage still has them.
    settingsService.save(client).catch(() => {});
  }, FLUSH_DELAY_MS);
}

/** Whether a change to this setting is still waiting to be saved. */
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
