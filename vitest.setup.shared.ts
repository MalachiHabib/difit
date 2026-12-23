import { afterAll, vi } from 'vitest';

console.error = vi.fn();

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
