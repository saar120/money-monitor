import type { Page } from '@playwright/test';
import type { Destination, ShellDriver } from '../contract/shell.ts';
import { addresses, documentDriver } from '../document.ts';
import { optionalText, textOf, whileShown } from '../text.ts';

export function vueShell(page: Page, origin: string): ShellDriver {
  const link = (path: string) => page.locator(`.app-sidebar a.nav-link[href="${path}"]`);

  return {
    ...documentDriver(page),
    async visit(path) {
      await page.goto(origin + path);
      await page.locator('main h1, .setup-shell').first().waitFor({ state: 'attached' });
    },
    goTo: (destination) => link(addresses[destination]).click(),
    async currentDestination() {
      const current = page.locator('.app-sidebar a[aria-current="page"]');
      return whileShown(current, async () => {
        const path = await current.first().getAttribute('href');
        const match = Object.entries(addresses).find(([, href]) => href === path);
        return (match?.[0] as Destination | undefined) ?? null;
      });
    },
    title: () => textOf(page.locator('main h1').first()),
    navigationNames: () =>
      page
        .locator('.app-sidebar a.nav-link')
        .evaluateAll((links) =>
          links.map((item) => item.getAttribute('aria-label') ?? item.textContent ?? ''),
        ),
    async reviewBadge() {
      const count = await optionalText(link('/insights').locator('.nav-count'));
      return count ? Number.parseInt(count, 10) : 0;
    },
    busy: () =>
      page.evaluate(() => {
        const inner = document.querySelector('main .content-inner');
        if (inner && inner.children.length < 2) return true;
        if (
          document.querySelector(
            'main [aria-busy="true"], main .skeleton-shimmer, main .cashflow-loading',
          )
        )
          return true;
        const empty = document.querySelector('main .category-list-empty');
        if (empty && /Loading|טוען/.test(empty.textContent ?? '')) return true;
        const settings = document.querySelector('main .settings-page');
        if (settings && !settings.querySelector('.settings-index, [role="alert"]')) return true;
        return false;
      }),
  };
}
