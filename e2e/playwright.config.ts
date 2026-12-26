import { defineConfig } from '@playwright/test';
import { TIMEZONE } from './backend/world.ts';
import type { Options } from './support/test.ts';

const ci = Boolean(process.env.CI);

export default defineConfig<Options>({
  testDir: './specs',
  outputDir: '../.e2e/results',
  // Every test owns its backend and database, so nothing is shared between workers.
  fullyParallel: true,
  workers: ci ? 2 : '60%',
  forbidOnly: ci,
  // A flaky journey is a bug to fix, not to retry.
  retries: 0,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: ci
    ? [['github'], ['html', { outputFolder: '../.e2e/report', open: 'never' }]]
    : [['list'], ['html', { outputFolder: '../.e2e/report', open: 'never' }]],
  use: {
    browserName: 'chromium',
    viewport: { width: 1280, height: 800 },
    timezoneId: TIMEZONE,
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'vue', use: { ui: 'vue' } },
    // Stage 3 removes this list as areas get their React drivers.
    {
      name: 'react',
      use: { ui: 'react' },
      grep: [
        /activity\.spec/,
        /home\.spec/,
        /budgets\.spec/,
        /(categories|alerts)\.spec/,
        /review\.spec/,
        /(explore|comparison|cash-flow)\.spec/,
        /net-worth\.spec/,
        /accounts\.spec/,
        /sync\.spec/,
        /settings\.spec/,
        /setup\.spec/,
        /subscriptions\.spec/,
        /advisor\.spec/,
        /menus\.spec/,
        /shell\.spec.*(live signs|old addresses|Hebrew layout|reaches Activity|palette finds)/,
      ],
    },
  ],
});
