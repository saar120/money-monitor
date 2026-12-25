import type { Page } from '@playwright/test';
import type { Destination, ShellDriver } from './contract/shell.ts';

/** The address of each destination. Both UIs keep them. */
export const addresses: Record<Destination, string> = {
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

/** What can be asked of any web page, whichever UI drew it. */
export function documentDriver(page: Page) {
  return {
    location: () => new URL(page.url()),
    async back() {
      await page.goBack();
    },
    async reload() {
      await page.reload();
    },
    async press(...keys) {
      for (const key of keys) await page.keyboard.press(key);
    },
    type: (text) => page.keyboard.type(text),
    focused: () =>
      page.evaluate(() => {
        const element = document.activeElement;
        if (!element || element === document.body) return '';
        const labelledBy = element
          .getAttribute('aria-labelledby')
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
        const label = (element as HTMLInputElement).labels?.[0];
        let labelled = '';
        if (label) {
          const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!element.contains(node)) labelled += `${node.textContent ?? ''} `;
          }
        }
        const name =
          element.getAttribute('aria-label') ??
          (labelledBy || undefined) ??
          (labelled.trim() || undefined) ??
          element.textContent ??
          '';
        return name.replace(/\s+/g, ' ').trim();
      }),
    focusInDialog: () =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"], [role="alertdialog"]')),
      ),
    overflows: () =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        const main = document.querySelector('main');
        return scrollWidth > clientWidth || (main ? main.scrollWidth > main.clientWidth : false);
      }),
    direction: () => page.evaluate(() => (document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')),
    theme: () =>
      page.evaluate(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')),
  } satisfies Partial<ShellDriver>;
}
