import type { Locator, Page } from '@playwright/test';
import type { DesktopBridge } from '../../src/shared/desktop-bridge.ts';
import { expect, known, test } from '../support/test.ts';

/** The native menu cannot be seen, so the stand-in records its entries and chooses one. */
interface MenuWindow {
  electronAPI: DesktopBridge;
  menu: string[];
  pick?: string;
}

const { books, market, subscription } = known;

test.use({ desktop: { platform: 'darwin' } });
test.skip(({ ui }) => ui !== 'react', 'Menus and page commands are built in React');

test.beforeEach(async ({ page, app: _app }) => {
  await page.addInitScript(() => {
    const host = globalThis as unknown as MenuWindow;
    host.electronAPI.showContextMenu = async (items) => {
      host.menu = items.map((item) => ('label' in item ? item.label : '-'));
      const chosen = items.find((item) => 'label' in item && item.label === host.pick);
      return chosen && 'id' in chosen ? chosen.id : null;
    };
  });
});

/** Right-clicks, chooses `pick` if given, and answers the entries the menu held. */
async function menu(page: Page, target: Locator, pick?: string) {
  await target.waitFor();
  await page.evaluate((choice) => {
    const host = globalThis as unknown as MenuWindow;
    host.menu = [];
    host.pick = choice;
  }, pick);
  await target.click({ button: 'right' });
  return page.evaluate(() => (globalThis as unknown as MenuWindow).menu);
}

const pinned = (page: Page) => page.getByRole('group', { name: 'Pinned' });

test('a transaction has its menu', async ({ app, page }) => {
  await app.shell.visit('/transactions');
  const row = page.locator('li[data-transaction]').filter({ hasText: books.description });
  expect(await menu(page, row, 'Open details')).toEqual([
    'Open details',
    'Set category…',
    'Leave out of reports',
    '-',
    `Show all from ${books.description}`,
    'Copy amount',
    'Copy description',
  ]);
  await expect.poll(() => app.shell.location().searchParams.get('transactionId')).not.toBeNull();
});

test('a category has the same menu on its tile and its row', async ({ app, page }) => {
  await app.shell.visit('/explore');
  const entries = ['Open', 'Show transactions', 'Pin to sidebar', '-', 'Edit category'];
  expect(await menu(page, page.locator('[data-tile-id="groceries"]'))).toEqual(entries);
  const row = page.locator('a[data-series="groceries"]');
  expect(await menu(page, row, 'Pin to sidebar')).toEqual(entries);
  await expect(pinned(page).locator('a[href*="/explore/category/groceries"]')).toBeVisible();
  expect(await menu(page, row, 'Edit category')).toContain('Unpin');
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Groceries');
  await app.categories.select('Cafe & Bar');
  await expect(page.getByLabel('Display name', { exact: true })).toHaveValue('Cafe & Bar');
  await expect(page).not.toHaveURL(/category=groceries/);
});

test('a merchant of a category has its menu', async ({ app, page }) => {
  await app.shell.visit('/explore/category/groceries');
  const row = page.locator(`[data-merchant="${market.description}"]`);
  expect(await menu(page, row, 'Show transactions')).toEqual([
    'Open',
    'Show transactions',
    'Pin to sidebar',
  ]);
  await expect.poll(() => app.shell.location().searchParams.get('search')).toBe(market.description);
});

test('an account has its menu, and Delete asks first', async ({ app, page }) => {
  await app.shell.visit('/accounts');
  const card = page.locator('[data-wallet] [data-account]').first();
  expect(await menu(page, card, 'Delete account')).toEqual([
    'Sync',
    'Show transactions',
    'Pin to sidebar',
    '-',
    'Edit',
    'Delete account',
  ]);
  const question = page.getByRole('dialog');
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
});

test('a subscription has its menu', async ({ app, page }) => {
  await app.shell.visit('/recurring-payments');
  const row = page.locator(`[data-subscription-row="${subscription.name}"]`);
  expect(await menu(page, row, 'Open')).toEqual(['Open', 'Exclude', '-', 'Copy amount']);
  await expect(page.locator('[data-subscription-details]')).toBeVisible();
});

test('a budget has its menu, and Delete asks first', async ({ app, page }) => {
  await app.shell.visit('/budgets');
  const tank = page.locator('[data-budget]').first();
  expect(await menu(page, tank, 'Delete')).toEqual(['Open', 'Move money', 'Edit', '-', 'Delete']);
  await expect(page.getByRole('alertdialog')).toBeVisible();
});

test('a chat in the Advisor has its menu', async ({ app, backend, page }) => {
  await backend.send('POST', '/ai/sessions', { id: crypto.randomUUID() });
  await app.shell.visit('/chat');
  const chat = page.locator('[data-chat-row]').first();
  expect(await menu(page, chat, 'Delete')).toEqual(['Delete']);
  await expect(page.getByRole('alertdialog')).toBeVisible();
});

test('a merchant with a Hebrew name can be pinned, is current, and unpinned', async ({
  app,
  page,
}) => {
  const name = 'קפה & מאפה 100%';
  await app.shell.visit(`/explore/merchant/${encodeURIComponent(name)}`);
  await page.getByRole('button', { name: 'Pin to sidebar' }).click();
  await expect(pinned(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Unpin' }).click();
  await expect(pinned(page)).toBeHidden();
});

test('Move up passes over a pin whose category is gone', async ({ app, page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'money-monitor-pins',
      JSON.stringify([
        { kind: 'category', id: 'groceries', label: 'Groceries' },
        { kind: 'category', id: 'gone', label: 'Gone' },
        { kind: 'merchant', id: 'Harbor Cinema', label: 'Harbor Cinema' },
      ]),
    );
  });
  await app.shell.visit('/');
  const links = pinned(page).getByRole('link');
  await expect(links).toHaveCount(2);
  await menu(page, links.filter({ hasText: 'Harbor Cinema' }), 'Move up');
  await expect(links.first()).toContainText('Harbor Cinema');
});

test('a page command runs from the search window', async ({ app, page }) => {
  await app.shell.visit('/transactions');
  await page
    .locator('li[data-transaction]')
    .filter({ hasText: books.description })
    .locator('[data-row-open]')
    .focus();
  await page.keyboard.press('Meta+k');
  await page.getByRole('option', { name: 'Set category…' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
});
