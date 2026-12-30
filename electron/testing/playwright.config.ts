import { defineConfig } from '@playwright/test';

/** Real Electron shell, no browser download needed: `npm run test:shell` after `electron:prebuild`. */
export default defineConfig({
  testDir: '.',
  testMatch: '*.smoke.ts',
  // Every test has its own data directory and instance lock.
  fullyParallel: true,
  // On Windows the native dialogs and foreground window share one desktop.
  workers: process.platform === 'win32' ? 1 : 2,
  // Allow the shell's own 30-second shutdown deadline to report its exit code.
  timeout: 60_000,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
});
