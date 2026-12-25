import type { App } from '../drivers/app.ts';
import type { Backend } from '../support/backend.ts';
import { expect, rates, test, TODAY } from '../support/test.ts';

const PENSION = 'Meadow Pension';
const COINS = 'Digital Coins';

interface SavedAsset {
  id: number;
  name: string;
  totalValueIls: number;
  holdings: {
    id: number;
    name: string;
    quantity: number;
    lastPrice: number | null;
    costBasis: number;
    resourceVersion: number;
  }[];
}

test.describe('the total', () => {
  test('is what the accounts and assets hold, less what is owed', async ({ app, backend }) => {
    await app.netWorth.open();
    const banks = sum((await app.netWorth.bankBalances()).map((bank) => bank.balance));
    const assets = sum((await app.netWorth.assets()).map((asset) => asset.value));
    const owed = sum((await app.netWorth.liabilities()).map((liability) => liability.balance));
    const { total, liquid } = await app.netWorth.summary();
    expect(total).toBeCloseTo(banks + assets - owed, 1);

    const saved = await backend.get<{ total: number; liquidTotal: number }>('/net-worth');
    expect({ total, liquid }).toEqual({
      total: expect.closeTo(saved.total, 1),
      liquid: expect.closeTo(saved.liquidTotal, 1),
    });
    // The split between kinds of assets covers everything that is owned.
    const allocated = sum((await app.netWorth.allocation()).map((slice) => slice.value));
    expect(allocated).toBeCloseTo(banks + assets, 1);
  });

  test('can be followed over the past months, with and without locked assets', async ({
    app,
    backend,
  }) => {
    const { series } = await backend.get<{ series: { total: number; liquidTotal: number }[] }>(
      '/net-worth/history?granularity=monthly',
    );
    const newest = series.at(-1)!;
    await app.netWorth.open();
    await expect.poll(() => app.netWorth.newestTrendValue()).toBeCloseTo(newest.total, 1);

    await app.netWorth.showTrend({ months: 3, liquid: true });
    await expect
      .poll(() => app.netWorth.newestTrendValue())
      .toBeCloseTo(Math.abs(newest.liquidTotal), 1);
  });

  test('comes back after it could not load', async ({ app, network }) => {
    await network.failNextRequest('GET', /\/api\/net-worth$/, 500);
    await app.netWorth.open();
    expect(await app.netWorth.failedToLoad()).toBe(true);

    await app.netWorth.retryLoading();
    await expect.poll(() => app.netWorth.failedToLoad()).toBe(false);
    await expect.poll(async () => (await app.netWorth.assets()).length).toBe(4);
  });
});

test.describe('assets', () => {
  test('a new pension balance moves the total and its history', async ({ app, backend }) => {
    await app.netWorth.open();
    const before = await app.netWorth.summary();

    await app.netWorth.openAsset(PENSION);
    expect(await app.netWorth.asset()).toMatchObject({ value: 125_500, invested: 500 });
    await app.netWorth.updateValue(140_000, 1_000);

    await expect
      .poll(() => app.netWorth.asset())
      .toMatchObject({ value: 140_000, invested: 1_500, return: 138_500 });
    await expect.poll(() => app.netWorth.newestHistoryValue()).toBe(140_000);
    expect(await app.netWorth.contributions()).toEqual([
      { date: TODAY, amount: 1_000 },
      { date: TODAY, amount: 500 },
    ]);

    await app.netWorth.open();
    await expect
      .poll(async () => (await app.netWorth.summary()).total)
      .toBeCloseTo(before.total + 14_500, 1);
    expect((await savedAsset(backend, PENSION)).totalValueIls).toBe(140_000);
  });

  test('a flat abroad is added, valued in shekels with its rent, and removed', async ({ app }) => {
    const flat = { name: 'Seaside Flat', value: 200_000 * rates.EUR };
    await app.netWorth.open();
    const before = await app.netWorth.summary();

    await app.netWorth.addAsset({
      name: flat.name,
      type: 'Real Estate',
      currency: 'EUR',
      value: 200_000,
      purchasePrice: 700_000,
    });
    await expect
      .poll(() => app.netWorth.assets())
      .toContainEqual({ name: flat.name, value: flat.value });
    await expect
      .poll(async () => (await app.netWorth.summary()).total)
      .toBeCloseTo(before.total + flat.value, 1);

    await app.netWorth.openAsset(flat.name);
    expect(await app.netWorth.asset()).toEqual({
      name: flat.name,
      value: flat.value,
      invested: 700_000,
      return: flat.value - 700_000,
      rent: 0,
    });
    await app.netWorth.recordRent({ amount: 1_000, date: '2026-09-01', note: 'September' });
    await expect
      .poll(() => app.netWorth.asset())
      .toMatchObject({
        value: flat.value,
        rent: 1_000 * rates.EUR,
        return: flat.value - 700_000 + 1_000 * rates.EUR,
      });

    await app.netWorth.open();
    await app.netWorth.deleteAsset(flat.name);
    await expect
      .poll(async () => (await app.netWorth.assets()).map((asset) => asset.name))
      .not.toContain(flat.name);
    await expect
      .poll(async () => (await app.netWorth.summary()).total)
      .toBeCloseTo(before.total, 1);
  });

  test('keeps what was typed when the name is taken', async ({ app, backend, guard }) => {
    guard.expectFailure(/\/api\/assets$/, 409);
    await app.netWorth.open();
    await app.netWorth.addAsset({ name: PENSION, type: 'Fund', institution: 'Harbor House' });
    await expect.poll(() => app.netWorth.formError()).not.toBeNull();

    await app.netWorth.renameAndSave('Harbor Fund');
    await expect
      .poll(async () => (await app.netWorth.assets()).map((asset) => asset.name))
      .toContain('Harbor Fund');
    expect(await savedAsset(backend, 'Harbor Fund')).toMatchObject({
      type: 'fund',
      institution: 'Harbor House',
    });
  });
});

test.describe('investments', () => {
  const PORTFOLIO = 'Global Portfolio';
  const FUND = 'World Index';

  /** Ten shares at $100 in a dollar account. */
  async function openPortfolio(app: App, backend: Backend) {
    const { id } = await backend.send<SavedAsset>('POST', '/assets', {
      name: PORTFOLIO,
      type: 'brokerage',
      currency: 'USD',
    });
    await backend.send('POST', `/assets/${id}/holdings`, {
      name: FUND,
      type: 'etf',
      currency: 'USD',
      quantity: 10,
      costBasis: 800,
      lastPrice: 100,
    });
    await app.netWorth.open();
    await app.netWorth.openAsset(PORTFOLIO);
  }

  test('new prices and quantities are worth the right amount in shekels', async ({
    app,
    backend,
  }) => {
    await openPortfolio(app, backend);
    await app.netWorth.updateHoldings({ [FUND]: { quantity: 12, price: 120 } });
    await expect
      .poll(() => app.netWorth.holdings())
      .toEqual([{ name: FUND, quantity: 12, value: 1_440, currency: 'USD' }]);

    await app.netWorth.showInShekels(true);
    await expect
      .poll(() => app.netWorth.holdings())
      .toEqual([{ name: FUND, quantity: 12, value: 1_440 * rates.USD, currency: 'ILS' }]);
    expect((await app.netWorth.asset()).value).toBeCloseTo(1_440 * rates.USD, 1);
    await expect.poll(() => app.netWorth.newestHistoryValue()).toBeCloseTo(1_440 * rates.USD, 1);

    // The choice of currency is remembered.
    await app.shell.reload();
    await expect.poll(async () => (await app.netWorth.holdings())[0]?.currency).toBe('ILS');
  });

  test('new prices are saved once when the reply is lost', async ({ app, backend, network }) => {
    await openPortfolio(app, backend);
    const [before] = (await savedAsset(backend, PORTFOLIO)).holdings;
    await network.loseNextResponse('POST', /\/holding-commands$/);

    await app.netWorth.updateHoldings({ [FUND]: { price: 120 } });
    await expect.poll(() => app.netWorth.holdingsError()).not.toBeNull();
    await app.netWorth.retryHoldings();

    await expect.poll(async () => (await app.netWorth.holdings())[0]?.value).toBe(1_200);
    expect(await app.netWorth.holdingsError()).toBeNull();
    expect((await savedAsset(backend, PORTFOLIO)).holdings[0]).toMatchObject({
      lastPrice: 120,
      resourceVersion: before!.resourceVersion + 1,
    });
  });

  test('never overwrites a change from another device without saying so', async ({
    app,
    backend,
    guard,
  }) => {
    guard.expectFailure(/\/holding-commands$/, 409);
    await openPortfolio(app, backend);
    const { id, resourceVersion } = (await savedAsset(backend, PORTFOLIO)).holdings[0]!;
    await backend.send('PUT', `/holdings/${id}`, { quantity: 30 });

    await app.netWorth.updateHoldings({ [FUND]: { quantity: 12 } });
    await expect.poll(() => app.netWorth.holdingsError()).not.toBeNull();
    expect((await savedAsset(backend, PORTFOLIO)).holdings[0]).toMatchObject({
      quantity: 30,
      resourceVersion: resourceVersion + 1,
    });

    // Saving again is a decision, and keeps the number that was typed.
    await expect
      .poll(async () => {
        if (await app.netWorth.holdingsError()) await app.netWorth.retryHoldings();
        return (await savedAsset(backend, PORTFOLIO)).holdings[0]!.quantity;
      })
      .toBe(12);
  });

  test('buying coins adds to them, and undoing the purchase takes them back', async ({
    app,
    backend,
  }) => {
    await app.netWorth.open();
    await app.netWorth.openAsset(COINS);
    expect(await app.netWorth.asset()).toMatchObject({
      value: 0.15 * rates.BTC,
      invested: 18_000,
      return: 0.15 * rates.BTC - 18_000,
    });

    await app.netWorth.recordMovement({
      type: 'buy',
      holding: 'Bitcoin',
      quantity: 0.05,
      pricePerUnit: 200_000,
    });
    await expect
      .poll(() => app.netWorth.asset())
      .toMatchObject({ value: 0.2 * rates.BTC, invested: 28_000 });
    expect(await app.netWorth.movements()).toEqual([
      { type: 'buy', holding: 'Bitcoin', quantity: 0.05 },
    ]);
    expect((await savedAsset(backend, COINS)).holdings[0]!.quantity).toBeCloseTo(0.2, 8);

    await app.netWorth.deleteNewestMovement();
    await expect
      .poll(() => app.netWorth.asset())
      .toMatchObject({ value: 0.15 * rates.BTC, invested: 18_000 });
    await expect.poll(() => app.netWorth.movements()).toEqual([]);
  });

  test('knows what was paid in when dollars were bought with shekels', async ({ app, backend }) => {
    const { id } = await backend.send<SavedAsset>('POST', '/assets', {
      name: PORTFOLIO,
      type: 'brokerage',
      currency: 'USD',
    });
    await backend.send('POST', `/assets/${id}/holdings`, {
      name: 'Dollars',
      type: 'cash',
      currency: 'USD',
      quantity: 0,
    });
    await app.netWorth.open();
    await app.netWorth.openAsset(PORTFOLIO);
    expect(await app.netWorth.asset()).toMatchObject({ invested: null, return: null });

    await app.netWorth.recordMovement({
      type: 'deposit',
      holding: 'Dollars',
      quantity: 1_000,
      paidInShekels: 3_700,
    });
    await expect
      .poll(() => app.netWorth.asset())
      .toMatchObject({
        value: 1_000,
        invested: 3_700,
        return: 1_000 * rates.USD - 3_700,
      });
  });
});

test('a loan in dollars lowers the total until it is removed', async ({ app }) => {
  const loan = 'Car Loan';
  const balanceOf = async () =>
    (await app.netWorth.liabilities()).find((liability) => liability.name === loan);
  await app.netWorth.open();
  const before = (await app.netWorth.summary()).total;

  await app.netWorth.addLiability({
    name: loan,
    type: 'Loan',
    currency: 'USD',
    originalAmount: 10_000,
    balance: 4_000,
  });
  await expect
    .poll(balanceOf)
    .toEqual({ name: loan, balance: 4_000 * rates.USD, paidOffPercent: 60 });
  await expect
    .poll(async () => (await app.netWorth.summary()).total)
    .toBeCloseTo(before - 4_000 * rates.USD, 1);

  await app.netWorth.setLiabilityBalance(loan, 3_000);
  await expect
    .poll(balanceOf)
    .toEqual({ name: loan, balance: 3_000 * rates.USD, paidOffPercent: 70 });
  await expect
    .poll(async () => (await app.netWorth.summary()).total)
    .toBeCloseTo(before - 3_000 * rates.USD, 1);

  await app.netWorth.deleteLiability(loan);
  await expect.poll(balanceOf).toBeUndefined();
  await app.shell.reload();
  await expect.poll(async () => (await app.netWorth.summary()).total).toBeCloseTo(before, 1);
});

async function savedAsset(backend: Backend, name: string): Promise<SavedAsset> {
  const asset = (await backend.get<SavedAsset[]>('/assets')).find((item) => item.name === name);
  if (!asset) throw new Error(`No saved asset is called "${name}"`);
  return asset;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
