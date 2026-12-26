import { notifyManager, QueryClientProvider } from '@tanstack/react-query';
import {
  render as renderPlain,
  renderHook as renderHookPlain,
  type RenderHookOptions,
  type RenderOptions,
} from '@testing-library/react';
import { AxiosError } from 'axios';
import { type ReactNode, useState } from 'react';
import { HotkeysProvider } from 'react-hotkeys-hook';

import { http } from './api';
import { createQueryClient } from './queryClient';

notifyManager.setScheduler(queueMicrotask);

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

function ServerCache({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const created = createQueryClient();
    const { queries, ...others } = created.getDefaultOptions();
    created.setDefaultOptions({ ...others, queries: { ...queries, retry: false } });
    return created;
  });
  return (
    <HotkeysProvider initiallyActiveScopes={['navigation']}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </HotkeysProvider>
  );
}

export const render = (ui: ReactNode, options?: Omit<RenderOptions, 'wrapper' | 'queries'>) =>
  renderPlain(ui, { wrapper: ServerCache, ...options });

export const renderHook = <Result, Props>(
  hook: (props: Props) => Result,
  options?: Omit<RenderHookOptions<Props>, 'wrapper' | 'queries'>,
) => renderHookPlain(hook, { wrapper: ServerCache, ...options });
