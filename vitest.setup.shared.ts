import { Agent, setGlobalDispatcher } from 'undici';
import { afterAll, vi } from 'vitest';

setGlobalDispatcher(new Agent({ pipelining: 0 }));

if (!process.env.VITEST_SERVER_TEST) {
  globalThis.fetch = vi.fn();
}

console.error = vi.fn();

// The next file in this worker starts clean.
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
