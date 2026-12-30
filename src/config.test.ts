import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Ensure required env var is set before importing the real module
process.env.CREDENTIALS_MASTER_KEY =
  process.env.CREDENTIALS_MASTER_KEY || 'test-config-functions-key';

// Import actual implementations (bypassing the global mock from setup.ts)
// config.ts has top-level await but works fine in vitest's ESM environment.
const {
  parseModelSpec,
  getAIModelSpec,
  getBatchModelSpec,
  getConfiguredBatchThinkingLevel,
  getConfiguredThinkingLevel,
  applyConfigFileToEnvironment,
  config,
  SECRET_KEYS,
} = await vi.importActual<typeof import('./config.js')>('./config.js');

describe('mobile access defaults', () => {
  it('is opt-in and owns the documented HTTPS listener', () => {
    expect(config.MOBILE_ACCESS_ENABLED).toBe(false);
    expect(config.MOBILE_ACCESS_HTTPS_PORT).toBe(8443);
  });

  it('treats the mobile public-ID key as an encrypted secret', () => {
    expect(SECRET_KEYS.has('MOBILE_PUBLIC_ID_KEY')).toBe(true);
  });
});

describe('categorization configuration', () => {
  it('defaults to the LLM provider and treats the TypeSafe key as a secret', () => {
    expect(config.CATEGORIZATION_PROVIDER).toBe('llm');
    expect(SECRET_KEYS.has('TYPESAFE_API_KEY')).toBe(true);
  });
});

describe('Electron config environment loading', () => {
  it('loads only schema-known keys without changing unknown config values', () => {
    const raw = {
      PORT: '4321',
      CLAUDE_CODE_OAUTH_TOKEN: 'leave-this-unknown-value-unchanged',
    };
    const environment: NodeJS.ProcessEnv = {};

    applyConfigFileToEnvironment(raw, environment);

    expect(environment.PORT).toBe('4321');
    expect(environment.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
    expect(raw.CLAUDE_CODE_OAUTH_TOKEN).toBe('leave-this-unknown-value-unchanged');
  });

  it('does not override a known value supplied by the Electron main process', () => {
    const environment: NodeJS.ProcessEnv = { API_TOKEN: 'session-token' };

    applyConfigFileToEnvironment({ API_TOKEN: 'stored-token' }, environment);

    expect(environment.API_TOKEN).toBe('session-token');
  });

  it('does not replace encrypted secrets when launched as the MCP helper', () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'money-monitor-mcp-config-'));
    const configPath = join(dataDir, 'config.json');
    const stored = {
      CREDENTIALS_MASTER_KEY: 'enc:unavailable-without-electron-safe-storage',
      MOBILE_PUBLIC_ID_KEY: 'enc:also-unavailable-without-electron-safe-storage',
      MOBILE_SERVER_ID: '9f94db6d-27de-49aa-8e34-0e3d8fda818f',
    };
    writeFileSync(configPath, JSON.stringify(stored));

    const { CREDENTIALS_MASTER_KEY: _masterKey, ...environment } = process.env;
    const child = spawnSync(
      process.execPath,
      ['--import', 'tsx', '-e', "import('./src/config.ts')"],
      {
        cwd: process.cwd(),
        env: {
          ...environment,
          MONEY_MONITOR_DATA_DIR: dataDir,
          MONEY_MONITOR_MCP_MODE: '1',
        },
        encoding: 'utf8',
      },
    );

    try {
      expect(child.status, child.stderr).toBe(0);
      expect(JSON.parse(readFileSync(configPath, 'utf8'))).toEqual(stored);
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  }, 15_000);
});

describe('boolean config flags', () => {
  it('parses saved false and true strings for SCRAPE_SHOW_BROWSER, AUTO_UPDATE_ENABLED and ISRACARD_SECTORS', () => {
    const directory = mkdtempSync(join(tmpdir(), 'money-bool-flags-'));
    const {
      CREDENTIALS_MASTER_KEY: _masterKey,
      SCRAPE_SHOW_BROWSER: _showBrowser,
      AUTO_UPDATE_ENABLED: _autoUpdate,
      ISRACARD_SECTORS: _sectors,
      ...baseEnv
    } = process.env;
    const run = (source = '') =>
      spawnSync(
        process.execPath,
        [
          '--import',
          'tsx',
          '-e',
          `import('./src/safe-storage.ts').then(s => { s.registerSafeStorage({ encrypt: v => Buffer.from(v), decrypt: v => v.toString() }); return import('./src/config.ts'); }).then(m => { ${source}; console.log(JSON.stringify({ showBrowser: m.config.SCRAPE_SHOW_BROWSER, autoUpdate: m.config.AUTO_UPDATE_ENABLED, sectors: m.config.ISRACARD_SECTORS })); })`,
        ],
        {
          cwd: process.cwd(),
          encoding: 'utf8',
          env: {
            ...baseEnv,
            MONEY_MONITOR_DATA_DIR: directory,
            MONEY_MONITOR_MCP_MODE: '',
          },
        },
      );
    try {
      const savedFalse = run(
        "m.saveConfigFile({ SCRAPE_SHOW_BROWSER: 'false', AUTO_UPDATE_ENABLED: 'false', ISRACARD_SECTORS: 'false' })",
      );
      expect(savedFalse.status, savedFalse.stderr).toBe(0);
      expect(JSON.parse(savedFalse.stdout.trim().split(/\r?\n/).at(-1)!)).toEqual({
        showBrowser: false,
        autoUpdate: false,
        sectors: false,
      });

      const reloadedFalse = run();
      expect(reloadedFalse.status, reloadedFalse.stderr).toBe(0);
      expect(JSON.parse(reloadedFalse.stdout.trim().split(/\r?\n/).at(-1)!)).toEqual({
        showBrowser: false,
        autoUpdate: false,
        sectors: false,
      });

      const savedTrue = run(
        "m.saveConfigFile({ SCRAPE_SHOW_BROWSER: 'true', AUTO_UPDATE_ENABLED: 'true', ISRACARD_SECTORS: 'true' })",
      );
      expect(savedTrue.status, savedTrue.stderr).toBe(0);
      expect(JSON.parse(savedTrue.stdout.trim().split(/\r?\n/).at(-1)!)).toEqual({
        showBrowser: true,
        autoUpdate: true,
        sectors: true,
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);
});

describe('desktop onboarding persistence', () => {
  it('keeps first-run setup pending across restarts until explicitly completed', () => {
    const directory = mkdtempSync(join(tmpdir(), 'money-onboarding-'));
    const run = (source = '') =>
      spawnSync(
        process.execPath,
        [
          '--import',
          'tsx',
          '-e',
          `import('./src/safe-storage.ts').then(s => { s.registerSafeStorage({ encrypt: v => Buffer.from(v), decrypt: v => v.toString() }); return import('./src/config.ts'); }).then(m => { ${source}; console.log(JSON.stringify({ done: m.config.ONBOARDING_COMPLETED, key: m.config.CREDENTIALS_MASTER_KEY })); })`,
        ],
        {
          cwd: process.cwd(),
          encoding: 'utf8',
          env: {
            ...process.env,
            MONEY_MONITOR_DATA_DIR: directory,
            MONEY_MONITOR_MCP_MODE: '',
            CREDENTIALS_MASTER_KEY: '',
            ONBOARDING_COMPLETED: undefined,
          },
        },
      );
    try {
      const first = run();
      expect(first.status, first.stderr).toBe(0);
      const initial = JSON.parse(first.stdout.trim());
      expect(initial.done).toBe(false);
      expect(initial.key).toHaveLength(64);
      expect(JSON.parse(run().stdout.trim().split(/\r?\n/).at(-1)!)).toEqual(initial);
      const completed = run(
        "m.saveConfigFile({ ONBOARDING_COMPLETED: 'true', APP_LANGUAGE: 'he', APP_THEME: 'dark' })",
      );
      expect(completed.status, completed.stderr).toBe(0);
      expect(JSON.parse(run().stdout.trim().split(/\r?\n/).at(-1)!)).toEqual({
        ...initial,
        done: true,
      });
      expect(JSON.parse(readFileSync(join(directory, 'config.json'), 'utf8'))).toMatchObject({
        APP_LANGUAGE: 'he',
        APP_THEME: 'dark',
      });
      // Upgrades from versions without the flag must not send existing users through setup.
      writeFileSync(
        join(directory, 'config.json'),
        JSON.stringify({ CREDENTIALS_MASTER_KEY: initial.key }),
      );
      expect(JSON.parse(run().stdout.trim().split(/\r?\n/).at(-1)!).done).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);
});

// ── parseModelSpec ───────────────────────────────────────────────────────────

describe('parseModelSpec', () => {
  it.each([
    ['openai:gpt-4o', { provider: 'openai', model: 'gpt-4o' }],
    ['claude-sonnet-4-6', { provider: 'anthropic', model: 'claude-sonnet-4-6' }],
    ['openrouter:openai/gpt-4o:free', { provider: 'openrouter', model: 'openai/gpt-4o:free' }],
  ])('parses %s', (input, expected) => {
    expect(parseModelSpec(input)).toEqual(expected);
  });
});

// ── getAIModelSpec ───────────────────────────────────────────────────────────

describe('getAIModelSpec', () => {
  beforeEach(() => {
    config.AI_MODEL = undefined;
    config.AI_PROVIDER = 'anthropic';
    config.AI_CHAT_MODEL = '';
    config.ANTHROPIC_MODEL = 'claude-sonnet-4-6';
  });

  it.each([
    [{ AI_MODEL: 'openai:gpt-4o' }, 'openai:gpt-4o'],
    [{ AI_PROVIDER: 'openai', AI_CHAT_MODEL: 'gpt-4o' }, 'openai:gpt-4o'],
    [{ AI_PROVIDER: 'anthropic', AI_CHAT_MODEL: '' }, 'anthropic:claude-sonnet-4-6'],
    [{ AI_PROVIDER: 'google', AI_CHAT_MODEL: '' }, 'google:claude-sonnet-4-6'],
  ])('resolves %j -> %s', (overrides, expected) => {
    Object.assign(config, overrides);
    expect(getAIModelSpec()).toBe(expected);
  });
});

// ── getBatchModelSpec ────────────────────────────────────────────────────────

describe('getBatchModelSpec', () => {
  beforeEach(() => {
    config.AI_BATCH_MODEL = undefined;
    config.AI_BATCH_PROVIDER = '';
    config.AI_BATCH_MODEL_ID = '';
    config.AI_MODEL = undefined;
    config.AI_PROVIDER = 'anthropic';
    config.AI_CHAT_MODEL = '';
    config.ANTHROPIC_MODEL = 'claude-sonnet-4-6';
  });

  it.each([
    [{ AI_BATCH_MODEL: 'openai:gpt-4o-mini' }, 'openai:gpt-4o-mini'],
    [
      {
        AI_PROVIDER: 'anthropic',
        AI_CHAT_MODEL: 'claude-haiku-3',
        AI_BATCH_PROVIDER: 'openai',
        AI_BATCH_MODEL_ID: 'gpt-4o-mini',
      },
      'openai:gpt-4o-mini',
    ],
    [{ AI_PROVIDER: 'google', AI_BATCH_MODEL_ID: 'gemini-flash' }, 'google:gemini-flash'],
    [{ AI_PROVIDER: 'openai', AI_CHAT_MODEL: 'gpt-4o' }, 'openai:gpt-4o'],
    [{ AI_PROVIDER: 'anthropic' }, 'anthropic:claude-sonnet-4-6'],
  ])('resolves %j -> %s', (overrides, expected) => {
    Object.assign(config, overrides);
    expect(getBatchModelSpec()).toBe(expected);
  });
});

describe('getConfiguredThinkingLevel', () => {
  beforeEach(() => {
    config.AI_THINKING_LEVEL = 'off';
    config.AI_BATCH_THINKING_LEVEL = 'inherit';
  });

  it('does not request reasoning when it is disabled or the model does not support it', () => {
    expect(getConfiguredThinkingLevel(true)).toBeUndefined();

    config.AI_THINKING_LEVEL = 'high';
    expect(getConfiguredThinkingLevel(false)).toBeUndefined();
  });

  it('returns the selected level for reasoning-capable models', () => {
    config.AI_THINKING_LEVEL = 'xhigh';
    expect(getConfiguredThinkingLevel(true)).toBe('xhigh');
  });
});

describe('getConfiguredBatchThinkingLevel', () => {
  beforeEach(() => {
    config.AI_THINKING_LEVEL = 'medium';
    config.AI_BATCH_THINKING_LEVEL = 'inherit';
  });

  it('inherits the chat setting by default', () => {
    expect(getConfiguredBatchThinkingLevel(true)).toBe('medium');
  });

  it('uses an explicit batch override only for reasoning-capable models', () => {
    config.AI_BATCH_THINKING_LEVEL = 'low';
    expect(getConfiguredBatchThinkingLevel(true)).toBe('low');
    expect(getConfiguredBatchThinkingLevel(false)).toBeUndefined();
  });
});
