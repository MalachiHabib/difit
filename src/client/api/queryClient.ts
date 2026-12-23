import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { isAxiosError } from 'axios';

const MAX_RETRIES = 2;

const shouldRetry = (failures: number, error: Error) =>
  failures < MAX_RETRIES && !(isAxiosError(error) && error.response && error.response.status < 500);

export const createQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, { queryKey, meta }) => {
        if (!meta?.isQuiet) console.error('Failed to load:', queryKey, error);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => console.error('Failed to save:', error),
    }),
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: shouldRetry,
        retryDelay: (attempt) => 300 * 2 ** attempt,
        networkMode: 'always',
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
