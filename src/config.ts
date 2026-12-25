import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { writeFileAtomicSync } from './atomic-write.js';
import { configPath } from './paths.js';
import {
  isSafeStorageAvailable,
  encryptSecret,
  decryptSecret,
  isEncrypted,
} from './safe-storage.js';
import { hardenOwnerOnlyFile } from './user-data-permissions.js';

export const isElectronMode = !!process.env.MONEY_MONITOR_DATA_DIR;
const isMcpMode = process.env.MONEY_MONITOR_MCP_MODE === '1';

// ── Keys whose values are secrets (encrypted at rest, redacted in API responses) ─
export const SECRET_KEYS = new Set([
  'CREDENTIALS_MASTER_KEY',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_OAUTH_TOKEN',
  'API_TOKEN',
  'OPENAI_API_KEY',
  'OPENCODE_API_KEY',
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'TYPESAFE_API_KEY',
  'TELEGRAM_BOT_TOKEN',
  'MOBILE_PUBLIC_ID_KEY',
]);

// ── Config file helpers (Electron mode) ─────────────────────────────────────

/** Read raw config.json (values may be encrypted). */
function loadRawConfigFile(): Record<string, string> | null {
  try {
    return JSON.parse(readFileSync(configPath, 'utf-8'));
  } catch (e: any) {
    if (e?.code === 'ENOENT') return null;
    console.error(`[Config] Failed to read config at ${configPath}:`, e?.message ?? e);
    throw e;
  }
}

/** Load config.json, decrypting any safeStorage-encrypted secret values. */
export function loadConfigFile(): Record<string, string> | null {
  const raw = loadRawConfigFile();
  if (!raw) return null;
  for (const key of SECRET_KEYS) {
    const val = raw[key];
    if (val && isEncrypted(val)) {
      try {
        raw[key] = decryptSecret(val);
      } catch (err) {
        console.error(
          `[Config] Failed to decrypt ${key}:`,
          err instanceof Error ? err.message : err,
        );
        throw new Error(
          `Cannot decrypt ${key}; unlock the original OS keychain before continuing`,
          { cause: err },
        );
      }
    }
  }
  return raw;
}

export function saveConfigFile(settings: Record<string, string>): void {
  if (
    isElectronMode &&
    !isSafeStorageAvailable() &&
    Object.entries(settings).some(([key, value]) => SECRET_KEYS.has(key) && value)
  ) {
    throw new Error('Secure storage is required to save desktop secrets');
  }
  const existing = loadRawConfigFile() ?? {};
  // Encrypt secret values when safe storage is available
  const toWrite: Record<string, string> = {};
  for (const [key, value] of Object.entries(settings)) {
    if (SECRET_KEYS.has(key) && isSafeStorageAvailable() && value) {
      toWrite[key] = encryptSecret(value);
    } else {
      toWrite[key] = value;
    }
  }
  const merged = { ...existing, ...toWrite };
  writeFileAtomicSync(configPath, JSON.stringify(merged, null, 2));
  if (isElectronMode) hardenOwnerOnlyFile(configPath);
  // Update process.env with plaintext values and re-parse config
  for (const [key, value] of Object.entries(settings)) {
    if (!isKnownConfigEnvironmentKey(key)) continue;
    process.env[key] = String(value);
  }
  config = envSchema.parse(process.env);
}

// ── Zod schema ──────────────────────────────────────────────────────────────

const THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
const BATCH_THINKING_LEVELS = ['inherit', ...THINKING_LEVELS] as const;

const booleanEnvValue = z.preprocess((value) => {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}, z.boolean());
const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('127.0.0.1'),
  // Existing installations without the flag keep their completed setup.
  ONBOARDING_COMPLETED: booleanEnvValue.default(true),
  APP_LANGUAGE: z.enum(['system', 'en', 'he']).default('system'),
  APP_THEME: z.enum(['system', 'light', 'dark']).default('system'),
  CREDENTIALS_MASTER_KEY: z.string().min(1, 'CREDENTIALS_MASTER_KEY is required'),
  SCRAPE_CRON: z.string().default('0 6 * * *'),
  SCRAPE_TIMEZONE: z.string().default('Asia/Jerusalem'),
  SCRAPE_START_DATE_MONTHS_BACK: z.coerce.number().default(3),
  ANTHROPIC_API_KEY: z.string().default(''),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-4-6'),
  AI_PROVIDER: z.string().default('anthropic'),
  AI_CHAT_MODEL: z.string().default(''),
  AI_THINKING_LEVEL: z.enum(THINKING_LEVELS).default('off'),
  AI_BATCH_PROVIDER: z.string().default(''),
  AI_BATCH_MODEL_ID: z.string().default(''),
  AI_BATCH_THINKING_LEVEL: z.enum(BATCH_THINKING_LEVELS).default('inherit'),
  CATEGORIZATION_PROVIDER: z.enum(['llm', 'typesafe', 'local']).default('llm'),
  TYPESAFE_API_KEY: z.string().default(''),
  OPENAI_API_KEY: z.string().default(''),
  OPENCODE_API_KEY: z.string().default(''),
  GEMINI_API_KEY: z.string().default(''),
  OPENROUTER_API_KEY: z.string().default(''),
  AI_MODEL: z.string().optional(),
  AI_BATCH_MODEL: z.string().optional(),
  ANTHROPIC_OAUTH_TOKEN: z.string().optional(),
  API_TOKEN: z.string().optional(),
  CORS_ORIGIN: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_ALLOWED_USERS: z.string().optional(),
  ISRACARD_SECTORS: booleanEnvValue.default(false),
  SCRAPE_TIMEOUT: z.coerce.number().default(120000),
  SCRAPE_SHOW_BROWSER: booleanEnvValue.default(false),
  AI_MAX_TURNS: z.coerce.number().int().min(1).max(20).default(8),
  AUTO_UPDATE_ENABLED: booleanEnvValue.default(true),
  MOBILE_ACCESS_ENABLED: booleanEnvValue.default(false),
  MOBILE_ACCESS_HTTPS_PORT: z.coerce.number().int().min(1).max(65_535).default(8443),
  MOBILE_SERVER_ID: z.string().uuid().optional(),
  MOBILE_PUBLIC_ID_KEY: z.string().min(32).optional(),
});

const CONFIG_ENVIRONMENT_KEYS = new Set(Object.keys(envSchema.shape));

function isKnownConfigEnvironmentKey(key: string): boolean {
  return CONFIG_ENVIRONMENT_KEYS.has(key);
}

/** Apply only schema-owned config fields; unknown fields remain untouched on disk. */
export function applyConfigFileToEnvironment(
  raw: Readonly<Record<string, string>>,
  environment: NodeJS.ProcessEnv = process.env,
): void {
  for (const [key, value] of Object.entries(raw)) {
    if (!isKnownConfigEnvironmentKey(key)) continue;
    // Don't override env vars set by the Electron main process.
    if (value == null || environment[key]) continue;
    let plain = value;
    if (SECRET_KEYS.has(key) && isEncrypted(value)) {
      try {
        plain = decryptSecret(value);
      } catch (err) {
        if (!isMcpMode) {
          console.error(
            `[Config] Failed to decrypt ${key}:`,
            err instanceof Error ? err.message : err,
          );
        }
        if (!isMcpMode)
          throw new Error(`Cannot decrypt ${key}; refusing to replace stored secrets`, {
            cause: err,
          });
        continue;
      }
    }
    environment[key] = String(plain);
  }
}

export type Config = z.infer<typeof envSchema>;
export let config: Config;

// ── Load config source ──────────────────────────────────────────────────────

if (!isElectronMode) {
  // Standalone: load .env from CWD
  const { config: loadDotenv } = await import('dotenv');
  loadDotenv();
} else {
  // Electron: load config.json into process.env (single disk read for both load and migration)
  const raw = loadRawConfigFile();
  if (raw) {
    applyConfigFileToEnvironment(raw);
  }
  // Security bootstrap creates config.json before the UI opens; track setup separately.
  if (!raw && !isMcpMode) {
    process.env.CREDENTIALS_MASTER_KEY ||= randomBytes(32).toString('hex');
    saveConfigFile({
      CREDENTIALS_MASTER_KEY: process.env.CREDENTIALS_MASTER_KEY,
      ONBOARDING_COMPLETED: 'false',
    });
  }
  // Auto-generate CREDENTIALS_MASTER_KEY if not set (first launch)
  if (!process.env.CREDENTIALS_MASTER_KEY) {
    const key = randomBytes(32).toString('hex');
    // The MCP helper cannot access Electron safeStorage and never scrapes.
    process.env.CREDENTIALS_MASTER_KEY = key;
    if (!isMcpMode) saveConfigFile({ CREDENTIALS_MASTER_KEY: key });
  }
  // Persist a non-secret server identity independently of process ports and
  // app versions. Pairing profiles use this to detect a different Mac/source.
  if (!isMcpMode && !process.env.MOBILE_SERVER_ID) {
    const serverId = randomUUID();
    process.env.MOBILE_SERVER_ID = serverId;
    saveConfigFile({ MOBILE_SERVER_ID: serverId });
  }
  // Separate pseudonymization from both the desktop bearer token and the bank
  // credential key. Rotating either must not change public mobile identifiers.
  if (!isMcpMode && !process.env.MOBILE_PUBLIC_ID_KEY) {
    const publicIdKey = randomBytes(32).toString('base64url');
    process.env.MOBILE_PUBLIC_ID_KEY = publicIdKey;
    saveConfigFile({ MOBILE_PUBLIC_ID_KEY: publicIdKey });
  }
  // Migrate plaintext secrets to encrypted form when safe storage becomes available
  if (isSafeStorageAvailable() && raw) {
    const toMigrate: Record<string, string> = {};
    for (const key of SECRET_KEYS) {
      const val = raw[key];
      if (val && !isEncrypted(val)) {
        toMigrate[key] = val;
      }
    }
    if (Object.keys(toMigrate).length > 0) {
      saveConfigFile(toMigrate);
      console.log(`[Config] Migrated ${Object.keys(toMigrate).length} secret(s) to safe storage`);
    }
  }
}

config = envSchema.parse(process.env);

/**
 * Parse a model spec string like "anthropic:claude-sonnet-4-6" or "openai:gpt-4o".
 * Falls back to `anthropic` provider if no colon separator is found (backward compat).
 */
export function parseModelSpec(spec: string): { provider: string; model: string } {
  const idx = spec.indexOf(':');
  if (idx === -1) return { provider: 'anthropic', model: spec };
  return { provider: spec.slice(0, idx), model: spec.slice(idx + 1) };
}

/** Resolve the effective AI model spec (AI_MODEL > AI_PROVIDER:AI_CHAT_MODEL > anthropic:ANTHROPIC_MODEL). */
export function getAIModelSpec(): string {
  if (config.AI_MODEL) return config.AI_MODEL;
  const model = config.AI_CHAT_MODEL || config.ANTHROPIC_MODEL;
  return `${config.AI_PROVIDER}:${model}`;
}

/** Resolve the batch model spec (AI_BATCH_MODEL > AI_BATCH_PROVIDER:AI_BATCH_MODEL_ID > chat spec). */
export function getBatchModelSpec(): string {
  if (config.AI_BATCH_MODEL) return config.AI_BATCH_MODEL;
  const provider = config.AI_BATCH_PROVIDER || config.AI_PROVIDER;
  const model = config.AI_BATCH_MODEL_ID || config.AI_CHAT_MODEL || config.ANTHROPIC_MODEL;
  return `${provider}:${model}`;
}

/** Return a provider-neutral reasoning level only when the selected model supports it. */
export function getConfiguredThinkingLevel(
  supportsReasoning: boolean,
): Exclude<Config['AI_THINKING_LEVEL'], 'off'> | undefined {
  if (!supportsReasoning || config.AI_THINKING_LEVEL === 'off') return undefined;
  return config.AI_THINKING_LEVEL;
}

/** Resolve the batch override, falling back to the chat thinking setting when requested. */
export function getConfiguredBatchThinkingLevel(
  supportsReasoning: boolean,
): Exclude<Config['AI_THINKING_LEVEL'], 'off'> | undefined {
  const level =
    config.AI_BATCH_THINKING_LEVEL === 'inherit'
      ? config.AI_THINKING_LEVEL
      : config.AI_BATCH_THINKING_LEVEL;
  if (!supportsReasoning || level === 'off') return undefined;
  return level;
}
