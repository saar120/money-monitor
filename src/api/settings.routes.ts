import cron from 'node-cron';
import { validTimeZone } from '../shared/schedule.js';
import type { ErrorBody, SuccessResponse } from '../shared/api/common.js';
import type {
  AiProvidersResponse,
  OAuthProvider,
  OAuthProviderStatusResponse,
  OAuthStartResponse,
  OAuthStatusResponse,
  SettingsResponse,
} from '../shared/api/settings.js';
import type { FastifyInstance } from 'fastify';
import { getModels } from '@earendil-works/pi-ai/compat';
import type { KnownProvider } from '@earendil-works/pi-ai';
import { config, isElectronMode, saveConfigFile, SECRET_KEYS } from '../config.js';
import { dataDir } from '../paths.js';
import type { OAuthFlow } from '../ai/auth.js';
import {
  hasAnthropicOAuth,
  startAnthropicOAuth,
  completeAnthropicOAuth,
  cancelAnthropicOAuth,
  logoutAnthropicOAuth,
  hasOpenAICodexOAuth,
  startOpenAICodexOAuth,
  completeOpenAICodexOAuth,
  cancelOpenAICodexOAuth,
  logoutOpenAICodexOAuth,
  PROVIDER_KEY_MAP,
} from '../ai/auth.js';
import { isDemoMode } from '../db/connection.js';

/** Settable keys (exposed in GET, writable in POST) */
const SETTABLE_KEYS = [
  'ONBOARDING_COMPLETED',
  'APP_LANGUAGE',
  'APP_THEME',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_OAUTH_TOKEN',
  'ANTHROPIC_MODEL',
  'AI_PROVIDER',
  'AI_CHAT_MODEL',
  'AI_THINKING_LEVEL',
  'AI_BATCH_PROVIDER',
  'AI_BATCH_MODEL_ID',
  'AI_BATCH_THINKING_LEVEL',
  'CATEGORIZATION_PROVIDER',
  'TYPESAFE_API_KEY',
  'OPENAI_API_KEY',
  'OPENCODE_API_KEY',
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'CREDENTIALS_MASTER_KEY',
  'SCRAPE_CRON',
  'SCRAPE_TIMEZONE',
  'SCRAPE_START_DATE_MONTHS_BACK',
  'ISRACARD_SECTORS',
  'SCRAPE_TIMEOUT',
  'SCRAPE_SHOW_BROWSER',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_ALLOWED_USERS',
  'AI_MAX_TURNS',
] as const;

function redact(value: string): string {
  if (value.length <= 4) return '********';
  return '****' + value.slice(-4);
}

export async function settingsRoutes(app: FastifyInstance) {
  app.get<{ Reply: SettingsResponse }>('/api/settings', async (_request, reply) => {
    if (!isElectronMode) {
      return reply.send({
        needsSetup: false,
        isElectron: false,
        settings: {},
        dataDir: '',
        oauth: { anthropic: false, 'openai-codex': false },
        demoMode: isDemoMode(),
      });
    }

    const settings: Record<string, string | number | boolean> = {};

    for (const key of SETTABLE_KEYS) {
      const value = config[key];
      if (value == null) {
        settings[key] = '';
      } else if (SECRET_KEYS.has(key) && typeof value === 'string' && value.length > 0) {
        settings[key] = redact(value);
      } else {
        settings[key] = value;
      }
    }

    return reply.send({
      needsSetup: !config.ONBOARDING_COMPLETED,
      isElectron: isElectronMode,
      settings,
      dataDir,
      oauth: { anthropic: hasAnthropicOAuth(), 'openai-codex': hasOpenAICodexOAuth() },
      demoMode: isDemoMode(),
    });
  });

  app.post<{ Reply: { 200: SuccessResponse; '4xx': ErrorBody; 500: ErrorBody } }>(
    '/api/settings',
    async (request, reply) => {
      if (!isElectronMode) {
        return reply.status(400).send({
          error: 'Settings can only be updated in Electron mode. Edit .env for standalone mode.',
        });
      }

      const body = request.body as Record<string, unknown>;
      if (
        'ONBOARDING_COMPLETED' in body &&
        ![true, false, 'true', 'false'].includes(body.ONBOARDING_COMPLETED as boolean | string)
      ) {
        return reply.status(400).send({ error: 'Onboarding completion must be true or false' });
      }
      for (const [key, choices] of Object.entries({
        APP_LANGUAGE: ['system', 'en', 'he'],
        APP_THEME: ['system', 'light', 'dark'],
      })) {
        if (key in body && !choices.includes(String(body[key]))) {
          return reply.status(400).send({ error: `Invalid ${key}` });
        }
      }
      if ('SCRAPE_TIMEZONE' in body && !validTimeZone(body.SCRAPE_TIMEZONE))
        return reply.status(400).send({ error: 'Invalid SCRAPE_TIMEZONE' });
      if (
        'SCRAPE_CRON' in body &&
        (typeof body.SCRAPE_CRON !== 'string' || !cron.validate(body.SCRAPE_CRON))
      )
        return reply.status(400).send({ error: 'Invalid SCRAPE_CRON' });
      const updates: Record<string, string> = {};

      for (const key of SETTABLE_KEYS) {
        if (key in body) {
          updates[key] = String(body[key]);
        }
      }

      if (Object.keys(updates).length === 0) {
        return reply.status(400).send({ error: 'No valid settings provided' });
      }

      try {
        saveConfigFile(updates);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        request.log.error(err, 'Failed to save config');
        return reply.status(500).send({ error: `Failed to save settings: ${msg}` });
      }
      return { success: true };
    },
  );

  // ── AI Provider registry ──────────────────────────────────────────────────────

  const PROVIDER_META: Record<string, { name: string; authTypes: readonly string[] }> = {
    anthropic: { name: 'Anthropic', authTypes: ['api_key', 'oauth'] },
    openai: { name: 'OpenAI', authTypes: ['api_key'] },
    'openai-codex': { name: 'ChatGPT Plus/Pro', authTypes: ['oauth'] },
    'opencode-go': { name: 'OpenCode Go', authTypes: ['api_key'] },
    google: { name: 'Google Gemini', authTypes: ['api_key'] },
    openrouter: { name: 'OpenRouter', authTypes: ['api_key'] },
  };

  const SUPPORTED_PROVIDERS = Object.entries(PROVIDER_KEY_MAP).map(([id, apiKeyField]) => ({
    id,
    apiKeyField,
    ...(PROVIDER_META[id] ?? { name: id, authTypes: ['api_key'] }),
  }));

  app.get<{ Reply: AiProvidersResponse }>('/api/ai/providers', async () => {
    const providers = SUPPORTED_PROVIDERS.map((p) => {
      const models = getModels(p.id as KnownProvider).map((m) => ({
        id: m.id,
        name: m.name,
        reasoning: m.reasoning,
      }));
      const keyValue = config[p.apiKeyField];
      return {
        ...p,
        models,
        hasKey: typeof keyValue === 'string' && keyValue.length > 0,
      };
    });
    return { providers };
  });

  // ── OAuth endpoints ──────────────────────────────────────────────────────────

  function registerOAuthRoutes(provider: OAuthProvider, flow: OAuthFlow) {
    app.post<{ Reply: { 200: OAuthStartResponse; 500: ErrorBody } }>(
      `/api/settings/oauth/${provider}/start`,
      async (_request, reply) => {
        try {
          const url = await flow.start();
          return { url };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return reply.status(500).send({ error: msg });
        }
      },
    );

    app.post<{ Reply: { 200: SuccessResponse; '4xx': ErrorBody; 500: ErrorBody } }>(
      `/api/settings/oauth/${provider}/complete`,
      async (request, reply) => {
        const { code } = (request.body ?? {}) as { code?: string };
        if (!code) {
          return reply.status(400).send({ error: 'Authorization code is required' });
        }
        try {
          await flow.complete(code);
          return { success: true };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return reply.status(500).send({ error: msg });
        }
      },
    );

    app.post<{ Reply: SuccessResponse }>(`/api/settings/oauth/${provider}/cancel`, async () => {
      flow.cancel();
      return { success: true };
    });

    app.post<{ Reply: SuccessResponse }>(`/api/settings/oauth/${provider}/logout`, async () => {
      flow.logout();
      return { success: true };
    });

    app.get<{ Reply: OAuthProviderStatusResponse }>(
      `/api/settings/oauth/${provider}/status`,
      async () => {
        return { connected: flow.hasOAuth() };
      },
    );
  }

  registerOAuthRoutes('anthropic', {
    start: startAnthropicOAuth,
    complete: completeAnthropicOAuth,
    cancel: cancelAnthropicOAuth,
    logout: logoutAnthropicOAuth,
    hasOAuth: hasAnthropicOAuth,
  });
  registerOAuthRoutes('openai-codex', {
    start: startOpenAICodexOAuth,
    complete: completeOpenAICodexOAuth,
    cancel: cancelOpenAICodexOAuth,
    logout: logoutOpenAICodexOAuth,
    hasOAuth: hasOpenAICodexOAuth,
  });

  app.get<{ Reply: OAuthStatusResponse }>('/api/settings/oauth/status', async () => {
    return {
      anthropic: hasAnthropicOAuth(),
      'openai-codex': hasOpenAICodexOAuth(),
    };
  });
}
