// Client access to the server-persisted user settings (~/.reins/config.json).
// localStorage stays as the synchronous cache and as the only store when no
// API server is available (e.g. the static demo site).

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

let cachedSettings: Promise<Record<string, unknown> | null> | null = null;

export function fetchClientSettings(): Promise<Record<string, unknown> | null> {
  cachedSettings ??= (async () => {
    try {
      const response = await fetch('/api/user-settings');
      if (!response?.ok) {
        return null;
      }
      const data: unknown = await response.json();
      if (isPlainObject(data) && isPlainObject(data.client)) {
        // A change made here may not have reached the server yet.
        return { ...data.client, ...pendingPatch };
      }
    } catch {
      // No API server (static demo site) or the request failed.
    }
    return null;
  })().finally(() => {
    // Only callers at the same moment share an answer: the settings can change at any time.
    cachedSettings = null;
  });
  return cachedSettings;
}

const FLUSH_DELAY_MS = 300;

let pendingPatch: Record<string, unknown> = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;

// Fire-and-forget: batches rapid changes (e.g. sidebar drag) into one PUT.
export function saveClientSettings(patch: Record<string, unknown>): void {
  Object.assign(pendingPatch, patch);
  if (flushTimer) {
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    const client = pendingPatch;
    pendingPatch = {};
    flushTimer = null;
    void (async () => {
      try {
        await fetch('/api/user-settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client }),
        });
      } catch {
        // Persisting settings is best-effort; localStorage still has them.
      }
    })();
  }, FLUSH_DELAY_MS);
}

/** Whether a change to this setting is still waiting to be saved. */
export function hasUnsavedClientSetting(key: string): boolean {
  return key in pendingPatch;
}

export function resetClientSettingsForTests(): void {
  cachedSettings = null;
  pendingPatch = {};
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}
