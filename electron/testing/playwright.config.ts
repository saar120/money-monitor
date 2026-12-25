import { defineConfig } from '@playwright/test';

/** Real Electron shell, no browser download needed: `npm run test:shell` after `electron:prebuild`. */
export default defineConfig({
  testDir: '.',
  testMatch: '*.smoke.ts',
  // Every test has its own data directory and instance lock.
  fullyParallel: true,
  workers: 2,
  timeout: 30_000,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
});
