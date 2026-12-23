import '@testing-library/jest-dom';
import { vi } from 'vitest';
import { Agent, setGlobalDispatcher } from 'undici';

setGlobalDispatcher(new Agent({ pipelining: 0 }));

if (!process.env.VITEST_SERVER_TEST) {
  global.fetch = vi.fn();
}

global.console.error = vi.fn();

Object.defineProperty(window, 'getComputedStyle', {
  value: () => ({
    getPropertyValue: () => '',
  }),
});

export const mockFetch = (response: any) => {
  (global.fetch as any).mockImplementation(() => {
    return Promise.resolve(Response.json(response));
  });
};

export const mockFetchError = (error: string) => {
  (global.fetch as any).mockRejectedValue(new Error(error));
};
