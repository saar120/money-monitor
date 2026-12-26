import type { Page } from '@playwright/test';
import type { Destination, ShellDriver } from '../contract/shell.ts';
import { addresses, documentDriver } from '../document.ts';
import { optionalText, textOf, whileShown } from '../text.ts';

export function reactShell(page: Page, origin: string): ShellDriver {
  const sidebar = page.getByRole('complementary').filter({ has: page.getByRole('navigation') });
  const link = (path: string) => sidebar.locator(`a[href="${path}"]`);

  return {
    ...documentDriver(page),
    async visit(path) {
      await page.goto(origin + path);
      // By tag: an address that opens a dialog hides the title from roles.
      await page.locator('h1').first().waitFor({ state: 'attached' });
    },
    goTo: (destination) => link(addresses[destination]).click(),
    async currentDestination() {
      const current = sidebar.locator('a[aria-current="page"]');
      return whileShown(current, async () => {
        const path = await current.first().getAttribute('href');
        const match = Object.entries(addresses).find(([, href]) => href === path);
        return (match?.[0] as Destination | undefined) ?? null;
      });
    },
    busy: async () => (await page.getByRole('main').locator('[aria-busy="true"]').count()) > 0,
    title: () => textOf(page.getByRole('heading', { level: 1 })),
    navigationNames: () =>
      sidebar
        .locator('nav a')
        .evaluateAll((links) =>
          links.map((item) => item.getAttribute('aria-label') ?? item.textContent ?? ''),
        ),
    async reviewBadge() {
      const count = await optionalText(link('/insights').locator('span').nth(1));
      return count ? Number.parseInt(count, 10) : 0;
    },
  };
}
