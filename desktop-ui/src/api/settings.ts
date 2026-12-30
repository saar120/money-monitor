import type { SuccessResponse } from '@shared/api/common';
import type {
  AiProvider,
  AiProvidersResponse,
  OAuthProvider,
  SettingsResponse,
  SettingsUpdateInput,
} from '@shared/api/settings';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { AiProvider, OAuthProvider, SettingsResponse, SettingsUpdateInput };

export const settingsQuery = queryOptions({
  queryKey: ['settings'],
  queryFn: ({ signal }) => http.get<SettingsResponse>('/settings', { signal }),
});

export const settingsQueries = {
  aiProviders: () =>
    queryOptions({
      queryKey: ['settings', 'ai-providers'],
      queryFn: ({ signal }) => http.get<AiProvidersResponse>('/ai/providers', { signal }),
      select: ({ providers }) => providers,
    }),
};

export const updateSettings = mutationOptions({
  mutationFn: (body: SettingsUpdateInput) => http.post<SuccessResponse>('/settings', body),
  meta: { changes: ['settings'] },
});
