import type { DemoStatusResponse, DemoToggleResponse } from '@shared/api/demo';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';
import { serverResources } from './resources';
import {
  clearTransactionEdits,
  flushTransactionEdits,
  hasPendingTransactionEdits,
} from './transactions';

export const demoQueries = {
  status: () =>
    queryOptions({
      queryKey: ['settings', 'demo'],
      queryFn: ({ signal }) => http.get<DemoStatusResponse>('/demo/status', { signal }),
      select: ({ demoMode }) => demoMode,
    }),
};

export const toggleDemoMode = mutationOptions({
  mutationFn: async (enabled: boolean) => {
    // Let in-flight edits finish on the current database before swapping it out.
    await flushTransactionEdits();
    if (hasPendingTransactionEdits()) {
      throw new Error('Retry or discard unsaved transaction edits before switching demo mode.');
    }
    const response = await http.post<DemoToggleResponse>('/demo/toggle', { enabled });
    // Drop queued state before server queries refresh against the other database.
    clearTransactionEdits();
    return response;
  },
  // Switching demo mode swaps the entire database, so every server-backed query must refresh.
  meta: { changes: serverResources },
});
