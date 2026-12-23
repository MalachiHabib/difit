import '@testing-library/jest-dom';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Testing Library adds this once per worker, which only covers the first file in it.
afterEach(cleanup);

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
