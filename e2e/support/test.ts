import { test as base, expect } from '@playwright/test';
import { shiftClock } from '../backend/clock.ts';
import { NOW, type World } from '../backend/world.ts';
import type { App } from '../drivers/app.ts';
import { uis, type UiName } from '../drivers/index.ts';
import { startBackend, type Backend } from './backend.ts';
import { installDesktopBridge, type DesktopOptions } from './desktop.ts';
import { watchPage, type PageGuard } from './guard.ts';
import { controlNetwork, type Network } from './network.ts';

export { expect };
export * from '../backend/world.ts';

export interface Options {
  /** Which UI to drive; set per Playwright project. */
  ui: UiName;
  /** The data the app starts with. */
  world: World;
  language: 'en' | 'he';
  theme: 'light' | 'dark';
  /** Runs the UI as if inside the desktop shell; `null` is a plain browser. */
  desktop: DesktopOptions | null;
}

interface Fixtures {
  /** The app as a person uses it. Specs never touch selectors. */
  app: App;
  /** The real server behind the app, private to this test. */
  backend: Backend;
  /** Fails the test on page errors, CSP violations and unexpected requests or responses. */
  guard: PageGuard;
  /** Breaks single requests, to see how the app recovers. */
  network: Network;
}

export const test = base.extend<Options & Fixtures>({
  ui: ['vue', { option: true }],
  world: ['seeded', { option: true }],
  language: ['en', { option: true }],
  theme: ['light', { option: true }],
  desktop: [null, { option: true }],

  backend: async ({ ui, world }, use, testInfo) => {
    const backend = await startBackend({ world, uiDir: uis[ui].dir, clockOffsetMs: clockOffset() });
    await use(backend);
    await backend.stop();
    if (testInfo.status !== testInfo.expectedStatus)
      await testInfo.attach('backend.log', { body: backend.log(), contentType: 'text/plain' });
  },

  guard: async ({ page, backend }, use) => {
    const guard = watchPage(page, backend.origin);
    await use(guard);
    guard.verify();
  },

  network: ({ page, guard }, use) => use(controlNetwork(page, guard)),

  app: async ({ page, ui, backend, guard: _guard, language, theme, desktop }, use) => {
    await page.addInitScript(shiftClock, clockOffset());
    await page.addInitScript(
      (choice) => {
        for (const [key, value] of Object.entries(choice))
          if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      },
      { 'money-monitor-language': language, 'money-monitor-theme': theme },
    );
    if (desktop) await page.addInitScript(installDesktopBridge, desktop);
    await use(uis[ui].create(page, backend.origin));
  },
});

function clockOffset(): number {
  return Date.parse(NOW) - Date.now();
}
