import type { DemoStatusResponse, DemoToggleResponse } from '@shared/api/demo';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';
import { serverResources } from './resources';

export const demoQueries = {
  status: () =>
    queryOptions({
      queryKey: ['settings', 'demo'],
      queryFn: ({ signal }) => http.get<DemoStatusResponse>('/demo/status', { signal }),
      select: ({ demoMode }) => demoMode,
    }),
};

export const toggleDemoMode = mutationOptions({
  mutationFn: (enabled: boolean) => http.post<DemoToggleResponse>('/demo/toggle', { enabled }),
  // Switching demo mode swaps the entire database, so every server-backed query must refresh.
  meta: { changes: serverResources },
});
