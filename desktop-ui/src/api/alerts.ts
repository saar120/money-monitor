import type {
  AlertSettings,
  TestAlertResponse,
  UpdateAlertSettingsInput,
} from '@shared/api/alerts';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { AlertSettings, TestAlertResponse, UpdateAlertSettingsInput };

export const alertQueries = {
  settings: () =>
    queryOptions({
      queryKey: ['alerts', 'settings'],
      queryFn: ({ signal }) => http.get<AlertSettings>('/alerts/settings', { signal }),
    }),
};

export const updateAlertSettings = mutationOptions({
  mutationFn: (body: UpdateAlertSettingsInput) =>
    http.patch<AlertSettings>('/alerts/settings', body),
  meta: { changes: ['alerts'] },
});

export const resetAlertSettings = mutationOptions({
  mutationFn: () => http.post<AlertSettings>('/alerts/settings/reset'),
  meta: { changes: ['alerts'] },
});

export const sendTestAlert = mutationOptions({
  mutationFn: () => http.post<TestAlertResponse>('/alerts/test'),
});
