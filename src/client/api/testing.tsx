import { notifyManager, QueryClientProvider } from '@tanstack/react-query';
import {
  render as renderPlain,
  renderHook as renderHookPlain,
  type RenderHookOptions,
  type RenderOptions,
} from '@testing-library/react';
import { AxiosError } from 'axios';
import { type ReactNode, useState } from 'react';

import { http } from './api';
import { createQueryClient } from './queryClient';

// Answers reach the page at once, not a timer later, so a test sees them inside its own act().
notifyManager.setScheduler(queueMicrotask);

// Tests stand in for the server by replacing the global fetch, so axios asks that.
http.defaults.adapter = async (config) => {
  const { method, responseType } = config;
  const body = config.data as string | undefined;
  const answer = await fetch(http.getUri(config), { method: method?.toUpperCase(), body });
  const response = {
    data: responseType === 'blob' ? await answer.blob() : await answer.text(),
    status: answer.status,
    statusText: answer.statusText,
    headers: {},
    config,
  };
  if (answer.ok) return response;
  throw new AxiosError(`${answer.status} ${answer.statusText}`, undefined, config, null, response);
};

/** What the page puts around everything, for tests: a cache of its own, and no waiting on retries. */
function ServerCache({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const created = createQueryClient();
    const { queries, ...others } = created.getDefaultOptions();
    created.setDefaultOptions({ ...others, queries: { ...queries, retry: false } });
    return created;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** Use these in place of the ones in @testing-library/react for anything that calls the server. */
export const render = (ui: ReactNode, options?: Omit<RenderOptions, 'wrapper' | 'queries'>) =>
  renderPlain(ui, { wrapper: ServerCache, ...options });

export const renderHook = <Result, Props>(
  hook: (props: Props) => Result,
  options?: Omit<RenderHookOptions<Props>, 'wrapper' | 'queries'>,
) => renderHookPlain(hook, { wrapper: ServerCache, ...options });
