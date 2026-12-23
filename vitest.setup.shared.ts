import { afterAll, vi } from 'vitest';

console.error = vi.fn();

const startTimer = globalThis.setTimeout;
const timers = new Set<ReturnType<typeof setTimeout>>();
globalThis.setTimeout = Object.assign((...args: Parameters<typeof setTimeout>) => {
  const timer = startTimer(...args);
  timers.add(timer);
  return timer;
}, startTimer);

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  timers.forEach((timer) => clearTimeout(timer));
  globalThis.setTimeout = startTimer;
});
