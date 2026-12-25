import { z } from 'zod';

export type OAuthProvider = 'anthropic' | 'openai-codex';

export interface OAuthStatusResponse {
  anthropic: boolean;
  'openai-codex': boolean;
}

export interface OAuthStartResponse {
  url: string;
}

export interface OAuthProviderStatusResponse {
  connected: boolean;
}

export const oauthCompleteSchema = z.object({
  code: z.string().min(1),
});
export type OAuthCompleteInput = z.input<typeof oauthCompleteSchema>;

export type SettingValue = string | number | boolean;
export type SettingsUpdateInput = Record<string, SettingValue>;

export interface SettingsResponse {
  /** A new install that has not finished the first-run setup. */
  needsSetup: boolean;
  isElectron: boolean;
  /** Saved values by name. Secrets arrive masked. */
  settings: Record<string, SettingValue>;
  dataDir: string;
  oauth: OAuthStatusResponse;
  demoMode: boolean;
}

export interface AiProviderModel {
  id: string;
  name: string;
  reasoning: boolean;
}

export interface AiProvider {
  id: string;
  name: string;
  models: AiProviderModel[];
  authTypes: readonly string[];
  apiKeyField: string;
  hasKey: boolean;
}

export interface AiProvidersResponse {
  providers: AiProvider[];
}
