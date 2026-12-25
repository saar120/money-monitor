import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';

vi.mock('../config.js', () => ({
  config: {
    PORT: 0,
    HOST: '127.0.0.1',
    CREDENTIALS_MASTER_KEY: 'test-master-key-0123456789abcdef0123456789abcdef',
    SCRAPE_CRON: '0 6 * * *',
    SCRAPE_TIMEZONE: 'Asia/Jerusalem',
    SCRAPE_START_DATE_MONTHS_BACK: 3,
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_MODEL: 'claude-sonnet-4-6',
    AI_PROVIDER: 'anthropic',
    AI_CHAT_MODEL: '',
    AI_THINKING_LEVEL: 'off',
    AI_BATCH_PROVIDER: '',
    AI_BATCH_MODEL_ID: '',
    AI_BATCH_THINKING_LEVEL: 'inherit',
    CATEGORIZATION_PROVIDER: 'llm',
    TYPESAFE_API_KEY: '',
    OPENAI_API_KEY: '',
    OPENCODE_API_KEY: '',
    GEMINI_API_KEY: '',
    OPENROUTER_API_KEY: '',
    API_TOKEN: 'test-token',
    CORS_ORIGIN: undefined,
    TELEGRAM_BOT_TOKEN: undefined,
    TELEGRAM_ALLOWED_USERS: undefined,
    SCRAPE_TIMEOUT: 120000,
    SCRAPE_SHOW_BROWSER: false,
    MOBILE_ACCESS_ENABLED: false,
    MOBILE_ACCESS_HTTPS_PORT: 8443,
    MOBILE_SERVER_ID: '00000000-0000-4000-8000-000000000001',
  },
  isElectronMode: false,
  loadConfigFile: () => null,
  saveConfigFile: vi.fn(),
}));

vi.mock('../paths.js', () => {
  const testDataDir = join(tmpdir(), 'test-money-monitor');
  return {
    usesElectronUserData: false,
    dataDir: testDataDir,
    dbPath: ':memory:',
    credentialsPath: join(testDataDir, 'credentials.enc'),
    chatDir: join(testDataDir, 'chat'),
    sessionsDir: join(testDataDir, 'chat', 'sessions'),
    configPath: join(testDataDir, 'config.json'),
  };
});

vi.mock('../scraper/scheduler.js', () => ({
  startScheduler: vi.fn(),
  stopScheduler: vi.fn(),
}));

vi.mock('../telegram/bot.js', () => ({
  startTelegramBot: vi.fn(),
  stopTelegramBot: vi.fn().mockResolvedValue(undefined),
  restartTelegramBot: vi.fn().mockResolvedValue(undefined),
}));
