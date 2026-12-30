import { registerHooks } from 'node:module';

const replaced = new Set(['israeli-bank-scrapers-core', './chromium.js']);
const fakeBank = new URL('./fake-bank.ts', import.meta.url).href;

/** Loads the fake bank wherever the backend imports the real scraper or its browser download. */
export function replaceBankModules(): void {
  registerHooks({
    resolve: (specifier, context, next) =>
      replaced.has(specifier) ? { url: fakeBank, shortCircuit: true } : next(specifier, context),
  });
}
