import type { SuccessResponse } from '@shared/api/common';
import type {
  AiProvider,
  AiProviderModel,
  AiProvidersResponse,
  OAuthCompleteInput,
  OAuthProvider,
  OAuthProviderStatusResponse,
  OAuthStartResponse,
  OAuthStatusResponse,
  SettingsResponse,
  SettingsUpdateInput,
} from '@shared/api/settings';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type {
  AiProvider,
  AiProviderModel,
  OAuthProvider,
  OAuthStatusResponse,
  SettingsResponse,
  SettingsUpdateInput,
};

export const settingsQuery = queryOptions({
  queryKey: ['settings'],
  queryFn: ({ signal }) => http.get<SettingsResponse>('/settings', { signal }),
});

export const settingsQueries = {
  current: () => settingsQuery,

  aiProviders: () =>
    queryOptions({
      queryKey: ['settings', 'ai-providers'],
      queryFn: ({ signal }) => http.get<AiProvidersResponse>('/ai/providers', { signal }),
      select: ({ providers }) => providers,
    }),

  oauthStatus: () =>
    queryOptions({
      queryKey: ['settings', 'oauth'],
      queryFn: ({ signal }) => http.get<OAuthStatusResponse>('/settings/oauth/status', { signal }),
    }),

  oauthProviderStatus: (provider: OAuthProvider) =>
    queryOptions({
      queryKey: ['settings', 'oauth', provider],
      queryFn: ({ signal }) =>
        http.get<OAuthProviderStatusResponse>(`/settings/oauth/${provider}/status`, { signal }),
      select: ({ connected }) => connected,
    }),
};

export const updateSettings = mutationOptions({
  mutationFn: (body: SettingsUpdateInput) => http.post<SuccessResponse>('/settings', body),
  meta: { changes: ['settings'] },
});

export const startOAuth = mutationOptions({
  mutationFn: (provider: OAuthProvider) =>
    http.post<OAuthStartResponse>(`/settings/oauth/${provider}/start`),
});

export const completeOAuth = mutationOptions({
  mutationFn: ({ provider, code }: OAuthCompleteInput & { provider: OAuthProvider }) =>
    http.post<SuccessResponse>(`/settings/oauth/${provider}/complete`, { code }),
  meta: { changes: ['settings'] },
});

export const cancelOAuth = mutationOptions({
  mutationFn: (provider: OAuthProvider) =>
    http.post<SuccessResponse>(`/settings/oauth/${provider}/cancel`),
});

export const logoutOAuth = mutationOptions({
  mutationFn: (provider: OAuthProvider) =>
    http.post<SuccessResponse>(`/settings/oauth/${provider}/logout`),
  meta: { changes: ['settings'] },
});
