import type { SettingsResponse } from '@shared/api/settings';
import { queryOptions } from '@tanstack/react-query';
import { http } from './http';

export const settingsQuery = queryOptions({
  queryKey: ['settings'],
  queryFn: ({ signal }) => http.get<SettingsResponse>('/settings', { signal }),
});
