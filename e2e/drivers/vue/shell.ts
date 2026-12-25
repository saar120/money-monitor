import type { Page } from '@playwright/test';
import type { Destination, ShellDriver } from '../contract/shell.ts';
import { textOf } from '../text.ts';

const links: Record<Destination, string> = {
  home: '/',
  activity: '/transactions',
  explore: '/explore',
  advisor: '/chat',
  review: '/insights',
  budgets: '/budgets',
  subscriptions: '/recurring-payments',
  'net-worth': '/net-worth',
  accounts: '/accounts',
  categories: '/categories',
  alerts: '/alerts',
  sync: '/scraping',
  settings: '/settings',
};

export function vueShell(page: Page, origin: string): ShellDriver {
  const link = (path: string) => page.locator(`.app-sidebar a.nav-link[href="${path}"]`);

  return {
    async visit(path) {
      await page.goto(origin + path);
      await page.locator('main h1, .setup-shell').first().waitFor({ state: 'attached' });
    },
    location: () => new URL(page.url()),
    goTo: (destination) => link(links[destination]).click(),
    async currentDestination() {
      const current = page.locator('.app-sidebar a[aria-current="page"]');
      if (!(await current.count())) return null;
      const path = await current.first().getAttribute('href');
      const match = Object.entries(links).find(([, href]) => href === path);
      return (match?.[0] as Destination | undefined) ?? null;
    },
    async back() {
      await page.goBack();
    },
    async reload() {
      await page.reload();
    },
    title: () => textOf(page.locator('main h1').first()),
    async press(...keys) {
      for (const key of keys) await page.keyboard.press(key);
    },
    focused: () =>
      page.evaluate(() => {
        const element = document.activeElement;
        if (!element || element === document.body) return '';
        const labelled = (element as HTMLInputElement).labels?.[0]?.textContent;
        const name = element.getAttribute('aria-label') ?? labelled ?? element.textContent ?? '';
        return name.replace(/\s+/g, ' ').trim();
      }),
    overflows: () =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        const main = document.querySelector('main');
        return scrollWidth > clientWidth || (main ? main.scrollWidth > main.clientWidth : false);
      }),
    direction: () => page.evaluate(() => (document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')),
    theme: () =>
      page.evaluate(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light')),
  };
}
