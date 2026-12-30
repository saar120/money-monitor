import {
  MutationCache,
  QueryClient,
  type InfiniteQueryExecuteOptions,
  type QueryExecuteOptions,
} from '@tanstack/react-query';
import { refresh, type Resource } from './resources';

declare module '@tanstack/react-query' {
  interface Register {
    queryKey: readonly [Resource, ...unknown[]];
    mutationMeta: {
      /** What this write changes. Those queries, and all computed from them, refresh after it. */
      changes?: readonly Resource[];
      /** The screen shows this failure itself, so no general message appears. */
      showsOwnError?: boolean;
    };
  }
}

/** Everything the server told us. There is one, so code outside components can use it too. */
export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    // Also after a failure: the write may have been saved without us hearing about it.
    onSettled: (_data, _error, _variables, _result, mutation, { client }) => {
      const changes = mutation.meta?.changes;
      if (changes) void refresh(client, ...changes);
    },
  }),
  defaultOptions: {
    queries: {
      // The server is on this machine: reads are cheap, and work without internet.
      networkMode: 'always',
      staleTime: 30_000,
      gcTime: 30 * 60_000,
      // For the same reason a failure is a real one. Say so at once and let the person retry.
      retry: false,
    },
    mutations: { networkMode: 'always' },
  },
});

/**
 * For route loaders: waits until every query has data, cached or new, so the page appears
 * complete. A failure is left to the page, whose `Section` shows it and offers a retry.
 */
export async function preload(...queries: (AnyQuery | AnyInfiniteQuery)[]): Promise<void> {
  await Promise.allSettled(
    queries.map((query) =>
      isInfinite(query)
        ? queryClient.infiniteQuery({ ...query, staleTime: 'static' })
        : queryClient.query({ ...query, staleTime: 'static' }),
    ),
  );
}

/**
 * For data that can take seconds, such as subscriptions while new ones are being recognised.
 * The page does not wait long for it: it opens without it and shows it when it comes.
 */
export async function preloadIfFast(...queries: AnyQuery[]): Promise<void> {
  await Promise.race([preload(...queries), new Promise((done) => setTimeout(done, 150))]);
}

// The queries have nothing in common but being loaded, so their data types do not matter here.
/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyQuery = QueryExecuteOptions<any, any, any, any, any>;
type AnyInfiniteQuery = InfiniteQueryExecuteOptions<any, any, any, any, any>;
/* eslint-enable @typescript-eslint/no-explicit-any */

function isInfinite(query: AnyQuery | AnyInfiniteQuery): query is AnyInfiniteQuery {
  return 'initialPageParam' in query;
}
