import type { Locator, Page } from '@playwright/test';
import type { NetWorthDriver, NewMovement } from '../contract/net-worth.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { parseAmount, optionalText, textOf } from '../text.ts';
import { choose } from './controls.ts';

async function amount(box: Locator) {
  return parseAmount((await box.locator('.sr-only').last().textContent()) ?? '');
}
async function newest(box: Locator) {
  const slider = box.getByRole('slider').first();
  if (!(await slider.count())) return amount(box);
  const text = (await slider.getAttribute('aria-valuetext')) ?? '';
  return parseAmount(text.slice(text.indexOf(', ') + 2));
}
export function reactNetWorth(page: Page, shell: ShellDriver): NetWorthDriver {
  const main = page.getByRole('main');
  const dialog = page.getByRole('dialog');
  const button = (name: string, scope: Locator | Page = page) =>
    scope.getByRole('button', { name, exact: true });
  const field = (name: string) => dialog.getByLabel(name, { exact: true }).first();
  const fill = async (name: string, value?: string | number) => {
    if (value !== undefined) await field(name).fill(String(value));
  };
  const pick = (name: string, value: string) =>
    choose(page, dialog.getByRole('combobox', { name, exact: true }), value);
  const menu = async (name: string) => page.getByRole('menuitem', { name, exact: true }).click();
  const save = async () => {
    await button('Save', dialog).click();
    await Promise.race([dialog.waitFor({ state: 'hidden' }), dialog.getByRole('alert').waitFor()]);
  };
  const error = () => optionalText(dialog.getByRole('alert'));
  const tab = (name: string) => page.getByRole('tab', { name, exact: true }).click();
  const hero = main.locator('[data-worth-hero]');
  const alert = main.getByRole('alert').first();
  const loan = (name: string) => main.locator('[data-loan]').filter({ hasText: name });
  const openAsset = async (name: string) => {
    await main.locator('[data-asset]').filter({ hasText: name }).click();
    await main.locator('[data-asset-value]').waitFor();
  };
  const startMovement = async (m: NewMovement) => {
    await button('Record', main).click();
    await dialog
      .getByRole('radio', { name: m.type[0]?.toUpperCase() + m.type.slice(1), exact: true })
      .click();
    await pick('Holding', m.holding);
    await fill('Quantity', m.quantity);
    await fill('Price per unit', m.pricePerUnit);
    await fill('Paid in shekels', m.paidInShekels);
  };
  async function rows(selector: string) {
    return Promise.all(
      (await main.locator(selector).all()).map(async (row) => ({
        name: await textOf(row.locator('bdi').first()),
        value: await amount(row),
      })),
    );
  }
  return {
    async open() {
      await shell.visit('/net-worth');
      await hero.or(alert).first().waitFor();
    },
    async summary() {
      await tab('Total');
      const total = await amount(hero);
      await tab('Liquid');
      const liquid = await amount(hero);
      await tab('Total');
      return { total, liquid };
    },
    async bankBalances() {
      return (await rows('[data-bank]')).map(({ name, value }) => ({ name, balance: value }));
    },
    assets: () => rows('[data-asset]'),
    async liabilities() {
      // A deleted row can disappear between locator reads. Take one DOM snapshot.
      const loans = await main.locator('[data-loan]').evaluateAll((nodes) =>
        nodes.map((row) => ({
          name: row.querySelector('bdi')?.textContent?.trim() ?? '',
          balance: row.querySelector('.sr-only')?.textContent ?? '',
          paidOffPercent: Number(row.textContent?.match(/(\d+)% paid off/)?.[1]),
        })),
      );
      return loans.map((item) => ({ ...item, balance: -parseAmount(item.balance) }));
    },
    async allocation() {
      return (
        await main
          .locator('[data-allocation]')
          .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('title') ?? ''))
      ).map((title) => ({
        type: title.split(' · ')[0] ?? '',
        value: parseAmount(title.split(' · ').at(-1) ?? ''),
      }));
    },
    async showTrend({ months, liquid }) {
      await button(months === 12 ? '1Y' : months + 'M').click();
      await tab(liquid ? 'Liquid' : 'Total');
    },
    newestTrendValue: () => newest(main.locator('[data-trend]')),
    failedToLoad: () => alert.isVisible(),
    retryLoading: () => button('Retry', alert).click(),
    async addAsset(a) {
      await button('Add').click();
      await menu('Add asset');
      await fill('Name', a.name);
      await pick('Type', a.type);
      if (a.currency) await pick('Currency', a.currency);
      await fill('Institution', a.institution);
      await fill('Value', a.value);
      await fill('Bought for', a.purchasePrice);
      await save();
    },
    async deleteAsset(name) {
      await openAsset(name);
      await button('More').click();
      await menu('Delete');
      await button('Delete', dialog).click();
      await hero.waitFor();
    },
    async addLiability(a) {
      await button('Add').click();
      await menu('Add liability');
      await fill('Name', a.name);
      await pick('Type', a.type);
      await fill('Currency', a.currency);
      await fill('Original amount', a.originalAmount);
      await fill('Current balance', a.balance);
      await save();
    },
    async setLiabilityBalance(name, balance) {
      await loan(name).click();
      await fill('Current balance', balance);
      await save();
    },
    async deleteLiability(name) {
      await loan(name).click();
      await button('Delete', dialog).click();
      await button('Delete', dialog).click();
      await dialog.waitFor({ state: 'hidden' });
    },
    formError: error,
    assetError: error,
    async renameAndSave(name) {
      await fill('Name', name);
      await save();
    },
    openAsset,
    async asset() {
      const optional = async (selector: string) =>
        (await main.locator(selector + ' .sr-only').count())
          ? amount(main.locator(selector))
          : null;
      return {
        name: await textOf(page.locator('h1')),
        value: await amount(main.locator('[data-asset-value]')),
        invested: await optional('[data-invested]'),
        return: await optional('[data-return]'),
        ...((await main.locator('[data-rent]').count())
          ? { rent: await amount(main.locator('[data-rent]')) }
          : {}),
      };
    },
    async updateValue(value, contribution) {
      await button('Update value').click();
      await fill('Value', value);
      await fill('Contribution', contribution);
      await save();
    },
    newestHistoryValue: () => newest(main.locator('[data-history]')),
    async contributions() {
      return Promise.all(
        (await main.locator('[data-movement=contribution]').all()).map(async (row) => ({
          date: (await row.locator('time').getAttribute('datetime')) ?? '',
          amount: await amount(row),
        })),
      );
    },
    async recordRent(r) {
      await button('Record rent').click();
      await fill('Amount', r.amount);
      await fill('Date', r.date);
      await field('Date').blur();
      await fill('Notes', r.note);
      await save();
    },
    async showInShekels(ils) {
      await page.getByRole('tab', { name: ils ? 'ILS' : /^(?!ILS)/ }).click();
    },
    async holdings() {
      return Promise.all(
        (await main.locator('[data-holding]').all()).map(async (row) => {
          const value = row.locator('[data-currency]');
          return {
            name: await textOf(row.locator('bdi').first()),
            quantity: parseAmount(await textOf(row.locator('td').first())),
            value: await amount(value),
            currency: (await value.getAttribute('data-currency')) ?? '',
          };
        }),
      );
    },
    async addHolding(h) {
      await main.getByRole('button', { name: /^Add (holding|coin)$/ }).click();
      await fill('Name', h.name);
      if (h.type) await pick('Type', h.type);
      await fill(h.type ? 'Currency' : 'Ticker', h.currency);
      await fill('Quantity', h.quantity);
      await fill('Cost', h.costBasis);
      await fill('Price per unit', h.lastPrice);
      await fill('Notes', h.notes);
      await save();
    },
    async updateHoldings(changes) {
      await button('Update values').click();
      for (const [name, c] of Object.entries(changes)) {
        if (c.quantity !== undefined)
          await main.getByLabel('Quantity: ' + name, { exact: true }).fill(String(c.quantity));
        if (c.price !== undefined)
          await main.getByLabel('Price per unit: ' + name, { exact: true }).fill(String(c.price));
      }
      await button('Save').click();
      await Promise.race([
        button('Save').waitFor({ state: 'hidden' }),
        main.locator('[data-prices-error]').waitFor(),
      ]);
    },
    holdingsError: () => optionalText(main.locator('[data-prices-error]')),
    async retryHoldings() {
      await button('Save').click();
      await button('Save').waitFor({ state: 'hidden' });
    },
    async closeDialog() {
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    },
    startMovement,
    async availableQuantityWarning() {
      const quantity = await optionalText(dialog.locator('[data-available] bdi'));
      return quantity === null ? null : parseAmount(quantity);
    },
    submitMovement: save,
    async recordMovement(m) {
      await startMovement(m);
      await save();
    },
    async movements() {
      return Promise.all(
        (await main.locator('[data-movement]').all()).map(async (row) => ({
          type: (await row.getAttribute('data-movement')) ?? '',
          holding: await textOf(row.locator('bdi').first()),
          quantity: parseAmount(await textOf(row.locator(':scope > bdi'))),
        })),
      );
    },
    async deleteNewestMovement() {
      await button('Undo', main).first().click();
      await button('Delete', dialog).click();
      await dialog.waitFor({ state: 'hidden' });
    },
  };
}

export async function selectStretch(page: Page) {
  const chart = page.locator('[data-trend]').getByRole('slider').first();
  await chart.focus();
  await chart.press('Shift+ArrowLeft');
  await page.locator('[data-stretch-handle=start]').press('ArrowLeft');
  return async () => ({
    change: await amount(page.locator('[data-worth-hero]')),
    start: await amount(page.locator('[data-stretch-value=start]')),
    end: await amount(page.locator('[data-stretch-value=end]')),
    added: await Promise.all((await page.locator('[data-added]').all()).map(amount)),
    rows: await Promise.all((await page.locator('[data-change]').all()).map(amount)),
  });
}
