import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { isAxiosError } from 'axios';

const MAX_RETRIES = 2;

/** A refusal, like a file that isn't there, stays one. Anything else may work the next time. */
const shouldRetry = (failures: number, error: Error) =>
  failures < MAX_RETRIES && !(isAxiosError(error) && error.response && error.response.status < 500);

/** How every call to the server behaves, unless its query says otherwise. */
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
        // The poll says what changed, so nothing goes stale by itself.
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: shouldRetry,
        retryDelay: (attempt) => 300 * 2 ** attempt,
        // The server is on this machine, so it answers without a network too.
        networkMode: 'always',
      },
      // Never sent twice: a comment could be saved twice.
      mutations: { retry: false, networkMode: 'always' },
    },
  });
