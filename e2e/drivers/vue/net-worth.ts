import type { Locator, Page } from '@playwright/test';
import type { NetWorthDriver } from '../contract/net-worth.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount, textOf } from '../text.ts';
import { choose } from './controls.ts';

export function vueNetWorth(page: Page, shell: ShellDriver): NetWorthDriver {
  const dialog = page.getByRole('dialog');
  const field = (label: string | RegExp) =>
    dialog.getByLabel(label, { exact: typeof label === 'string' });
  const submit = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const rowsUnder = (heading: string) =>
    page.locator(`h2:text-is("${heading}") + section > div.group`);
  const notice = page.locator('.networth-page > .ledger-notice');
  const headline = (label: string) =>
    page.locator('.networth-hero').locator(`p:text-is("${label}") + p`);
  const trend = page.locator('#chart-networth-trend');
  const metrics = page.locator('.asset-metric');
  const section = (heading: string) =>
    page.locator('.finance-section').filter({ has: page.locator(`h2:text-is("${heading}")`) });
  const holdingsTable = page.locator('.finance-section-ledger table');
  const movementRows = page.locator('.finance-ledger-row.group');

  async function openAddMenu(item: string) {
    await page.locator('#toolbar-actions').getByRole('button', { name: 'Add' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  }
  async function hide(name: string, button: string) {
    await page.getByRole('button', { name: `Delete: ${name}`, exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: button }).click();
  }

  return {
    async open() {
      await shell.visit('/net-worth');
      await headline('Total net worth').or(notice).first().waitFor();
    },
    summary: async () => ({
      total: parseAmount(await textOf(headline('Total net worth'))),
      liquid: parseAmount(await textOf(headline('Liquid net worth'))),
    }),
    bankBalances: async () =>
      (
        await texts(page.locator('.networth-banks section'), { name: 'h2', balance: 'div > div' })
      ).map(({ name, balance }) => ({ name, balance: parseAmount(balance) })),
    assets: async () =>
      (
        await texts(rowsUnder('Assets'), { name: 'button.text-start', value: 'p.tabular-nums' })
      ).map(({ name, value }) => ({ name, value: shekels(value) })),
    liabilities: async () =>
      (
        await texts(rowsUnder('Liabilities'), {
          name: 'p.font-medium',
          balance: 'p.tabular-nums',
          paidOff: '.mt-2 span',
        })
      ).map(({ name, balance, paidOff }) => ({
        name,
        balance: shekels(balance.replace(/remaining.*/, '')),
        paidOffPercent: Number.parseInt(paidOff, 10),
      })),
    allocation: async () =>
      (await texts(page.locator('.allocation-values li'), { type: 'bdi', value: 'strong' })).map(
        ({ type, value }) => ({ type, value: parseAmount(value) }),
      ),
    async showTrend({ months, liquid }) {
      const pick = (name: string) => trend.getByRole('button', { name, exact: true }).click();
      await pick(months === 12 ? '1Y' : `${months}M`);
      await pick(liquid ? 'Liquid' : 'Total');
    },
    newestTrendValue: () => newestPoint(page, trend),
    failedToLoad: async () => (await notice.count()) > 0,
    retryLoading: () => notice.getByRole('button').click(),

    async addAsset({ name, type, currency, institution, value, purchasePrice }) {
      await openAddMenu('Add asset');
      await field('Name').fill(name);
      await choose(page, field('Type'), type);
      if (currency)
        await choose(page, field('Currency'), `${currency} (${symbols[currency] ?? ''})`);
      if (institution) await field('Institution').fill(institution);
      if (value !== undefined) await field(/^Property Value/).fill(String(value));
      if (purchasePrice !== undefined) await field(/^Purchase Price/).fill(String(purchasePrice));
      await submit('Add Asset');
    },
    deleteAsset: (name) => hide(name, 'Hide Asset'),
    async addLiability({ name, type, currency, originalAmount, balance }) {
      await openAddMenu('Add liability');
      await field('Name').fill(name);
      await choose(page, field('Type'), type);
      if (currency) await field('Currency').fill(currency);
      await field('Original Amount').fill(String(originalAmount));
      await field('Current Balance').fill(String(balance));
      await submit('Add Liability');
    },
    async setLiabilityBalance(name, balance) {
      await page.getByRole('button', { name: `Edit: ${name}`, exact: true }).click();
      await field('Current Balance').fill(String(balance));
      await submit('Save Changes');
    },
    deleteLiability: (name) => hide(name, 'Hide Liability'),
    formError: () => optionalText(dialog.getByRole('alert')),
    async renameAndSave(name) {
      await field('Name').fill(name);
      await dialog.getByRole('button', { name: /^(Add|Save)/ }).click();
    },

    async openAsset(name) {
      await rowsUnder('Assets').getByRole('button', { name, exact: true }).click();
      await metrics.first().waitFor();
    },
    async asset() {
      const figures = await texts(metrics, { label: 'h2', amount: '.asset-metric-value > div' });
      const figure = (label: RegExp) => {
        const amount = figures.find((item) => label.test(item.label))?.amount ?? '';
        return /\d/.test(amount) ? parseAmount(amount) : null;
      };
      return {
        name: await textOf(page.locator('.asset-view h1')),
        value: figure(/value/)!,
        invested: figure(/invested|contributed|purchase/i),
        return: figure(/return/i),
        rent: figure(/\brent\b/) ?? undefined,
      };
    },
    async updateValue(value, contribution) {
      await page.getByRole('button', { name: 'Update value', exact: true }).click();
      await field(/^(Current|Property) Value/).fill(String(value));
      if (contribution !== undefined) await field(/^New Contribution/).fill(String(contribution));
      await dialog.getByRole('button', { name: /^(Update|Save)$/ }).click();
    },
    newestHistoryValue: () => newestPoint(page, section('Value over time')),
    contributions: async () =>
      (
        await texts(section('Contribution history').locator('.finance-ledger-row'), {
          date: 'span:first-child',
          amount: 'span:last-child',
        })
      ).map(({ date, amount }) => ({ date: isoDate(date), amount: parseAmount(amount) })),
    async recordRent({ amount, date, note }) {
      await page.getByRole('button', { name: 'Record rent income' }).click();
      await field(/^Amount/).fill(String(amount));
      await field('Date').fill(date);
      if (note) await field(/^Notes/).fill(note);
      await submit('Record');
    },
    async showInShekels(inShekels) {
      // The button names the currency it switches to.
      const toShekels = page.locator('.asset-view').getByRole('button', { name: /^[A-Z]{3}$/ });
      if (((await textOf(toShekels)) === 'ILS') === inShekels) await toShekels.click();
    },

    async holdings() {
      // One read, so headers and rows always belong together while the page redraws.
      const tables = await holdingsTable.evaluateAll((items) =>
        items.map((table) => {
          const read = (selector: string) =>
            [...table.querySelectorAll(selector)].map((row) =>
              // Cells turn into inputs while values are being updated.
              [...row.children].map(
                (cell) => cell.querySelector('input')?.value ?? cell.textContent ?? '',
              ),
            );
          return { headers: read('thead tr')[0] ?? [], rows: read('tbody tr') };
        }),
      );
      const { headers, rows } = tables[0] ?? { headers: [], rows: [] };
      return rows.map((cells) => {
        const cell = (header: string) =>
          clean(cells[headers.findIndex((item) => clean(item).startsWith(header))] ?? '');
        const value = cell('Value');
        return {
          name: cell('Name'),
          quantity: parseAmount(cell('Quantity')),
          value: parseAmount(value),
          currency: Object.entries(symbols).find(([, symbol]) => value.includes(symbol))?.[0] ?? '',
        };
      });
    },
    async addHolding({ name, type, currency, quantity, costBasis, lastPrice, notes }) {
      await page
        .getByRole('button', { name: /^Add (holding|Coin)$/ })
        .first()
        .click();
      await field('Name').fill(name);
      if (type) await choose(page, field('Type'), type);
      await field(/^Currency/).fill(currency);
      await field('Quantity').fill(String(quantity));
      if (costBasis !== undefined) await field(/^Cost Basis/).fill(String(costBasis));
      if (lastPrice !== undefined) await field(/^Last Price/).fill(String(lastPrice));
      if (notes !== undefined) await field('Notes').fill(notes);
      await dialog.getByRole('button', { name: /^Add (Holding|Coin)$/ }).click();
    },
    async updateHoldings(changes) {
      await page.getByRole('button', { name: 'Update values' }).click();
      for (const [name, { quantity, price }] of Object.entries(changes)) {
        const input = (label: string) =>
          holdingsTable.getByLabel(`${label}: ${name}`, { exact: true });
        if (quantity !== undefined) await input('Quantity').fill(String(quantity));
        if (price !== undefined) await input('Price per unit').fill(String(price));
      }
      await page.getByRole('button', { name: 'Save', exact: true }).click();
    },
    holdingsError: () => optionalText(page.locator('.finance-section-heading [role="alert"]')),
    retryHoldings: () => page.getByRole('button', { name: 'Save', exact: true }).click(),
    assetError: () => optionalText(page.locator('.asset-view > [role="alert"]')),
    closeDialog: () => dialog.getByRole('button', { name: 'Cancel', exact: true }).click(),

    async recordMovement(movement) {
      await page.getByRole('button', { name: 'Add movement', exact: true }).first().click();
      await choose(page, field('Type'), movement.type);
      await choose(page, field(/^(Holding|Coin)/), movement.holding);
      await field(/^Quantity/).fill(String(movement.quantity));
      if (movement.pricePerUnit !== undefined)
        await field(/^Price per Unit/).fill(String(movement.pricePerUnit));
      if (movement.paidInShekels !== undefined)
        await field(/^ILS Cost Basis/).fill(String(movement.paidInShekels));
      await submit('Record Movement');
    },
    async startMovement(movement) {
      await page.getByRole('button', { name: 'Add movement', exact: true }).first().click();
      await choose(page, field('Type'), movement.type);
      await choose(page, field(/^(Holding|Coin)/), movement.holding);
      await field(/^Quantity/).fill(String(movement.quantity));
      if (movement.pricePerUnit !== undefined)
        await field(/^Price per Unit/).fill(String(movement.pricePerUnit));
      if (movement.paidInShekels !== undefined)
        await field(/^ILS Cost Basis/).fill(String(movement.paidInShekels));
    },
    movementWarning: () => optionalText(dialog.locator('p', { hasText: 'Max available:' })),
    submitMovement: () => submit('Record Movement'),
    movements: async () =>
      (
        await texts(movementRows, {
          type: '.items-center > :first-child',
          holding: '.items-center > span',
          quantity: '.tabular-nums',
        })
      ).map(({ type, holding, quantity }) => ({
        type,
        holding,
        quantity: parseAmount(quantity.split(' ')[0]!),
      })),
    async deleteNewestMovement() {
      await movementRows.first().getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    },
  };
}

const symbols: Record<string, string> = { ILS: '₪', USD: '$', EUR: '€', GBP: '£' };

/** The shekel part of `₪10.00` or `$3.00 (₪10.80)`. */
function shekels(text: string): number {
  return parseAmount(text.slice(text.search(/[-−]?₪/)));
}

/** `Sep 15, 2026` as `2026-09-15`. */
function isoDate(text: string): string {
  return new Date(`${text} UTC`).toISOString().slice(0, 10);
}

/** Reads the text of several parts of every row at once; a missing part is empty. */
async function texts<Part extends string>(rows: Locator, parts: Record<Part, string>) {
  const raw = await rows.evaluateAll(
    (items, selectors) =>
      items.map((item) =>
        Object.entries(selectors as Record<string, string>).map(([part, selector]) => [
          part,
          item.querySelector(selector)?.textContent ?? '',
        ]),
      ),
    parts,
  );
  return raw.map(
    (row) =>
      Object.fromEntries(row.map(([part, text]) => [part!, clean(text!)])) as Record<Part, string>,
  );
}

/** Charts are drawn on a canvas, so their numbers are only readable from the tooltip. */
async function newestPoint(page: Page, area: Locator): Promise<number> {
  const chart = area.locator('canvas');
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  // Entering the plot again redraws the tooltip after the data changed.
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.move(box.x + box.width - 16, box.y + 60);
  return parseAmount(await textOf(area.locator('x-vue-echarts b')));
}
