import { Agent, setGlobalDispatcher } from 'undici';
import { afterAll, vi } from 'vitest';

// Disable keep-alive for tests to prevent ECONNRESET errors
// Use pipelining=0 instead of keepAlive=false for this version of undici
setGlobalDispatcher(new Agent({ pipelining: 0 }));

// Mock fetch globally for component tests, but not for server integration tests
if (!process.env.VITEST_SERVER_TEST) {
  globalThis.fetch = vi.fn();
}

// Mock console.error to suppress error logs during tests
console.error = vi.fn();

// The next file in this worker starts clean.
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
