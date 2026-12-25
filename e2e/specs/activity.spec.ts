import { editElsewhere, savedTransaction, savedTransactions } from '../support/data.ts';
import { expect, known, LAST_MONTH, test, THIS_MONTH } from '../support/test.ts';

const { coffee, market, books, refund, bulk } = known;

test.describe('finding transactions', () => {
  test('opens on this month and agrees with the saved data', async ({ app, backend }) => {
    await app.activity.open();

    const { pagination, totals } = await backend.get<{
      pagination: { total: number };
      totals: { currency: string; income: number; expense: number }[];
    }>(`/transactions?startDate=${THIS_MONTH}-01&endDate=${THIS_MONTH}-30`);
    const shekels = totals.find((entry) => entry.currency === 'ILS')!;
    await expect.poll(() => app.activity.month()).toBe(THIS_MONTH);
    await expect.poll(() => app.activity.count()).toBe(pagination.total);
    await expect
      .poll(() => app.activity.totals())
      .toEqual({
        income: expect.closeTo(shekels.income, 1),
        spending: expect.closeTo(shekels.expense, 1),
      });

    const { description, amount } = known.lastMonthMarket;
    await app.activity.previousMonth();
    await expect.poll(() => app.activity.month()).toBe(LAST_MONTH);
    await expect
      .poll(() => app.activity.rows())
      .toContainEqual(expect.objectContaining({ description, amount }));
    await app.activity.openTransaction(description);
    await expect.poll(() => app.activity.details()).toMatchObject({ amount });
  });

  test('searches every month by merchant and by bank memo', async ({ app }) => {
    await app.activity.open();

    await app.activity.search('Green Market');
    await expect.poll(async () => amounts(await app.activity.rows())).toEqual([-215.3, -180]);

    await app.activity.search('weekly shop');
    await expect
      .poll(() => app.activity.rows())
      .toEqual([expect.objectContaining({ description: market.description })]);

    await app.activity.search('nothing is called this');
    await expect.poll(() => app.activity.rows()).toEqual([]);
  });

  test('narrows the list with filters and clears them', async ({ app }) => {
    await app.activity.open();
    const everything = await app.activity.count();

    await app.activity.filter({ category: 'Shopping', direction: 'Income' });
    await expect
      .poll(() => app.activity.rows())
      .toEqual([expect.objectContaining({ description: refund.description, amount: 30 })]);

    await app.activity.clearFilters();
    await expect.poll(() => app.activity.count()).toBe(everything);

    await app.activity.filter({ from: books.date, to: books.date, category: 'Shopping' });
    await expect
      .poll(async () => (await app.activity.rows()).map((row) => row.description).sort())
      .toEqual([books.description, refund.description]);
  });

  test('opens a bookmarked view', async ({ app }) => {
    await app.activity.open({ month: LAST_MONTH, category: 'groceries', search: 'Green Market' });
    // A search looks through all dates, whatever the month.
    await expect.poll(async () => amounts(await app.activity.rows())).toEqual([-215.3, -180]);

    await app.activity.search('');
    await expect.poll(() => app.activity.month()).toBe(LAST_MONTH);
    await expect
      .poll(async () => new Set((await app.activity.rows()).map((row) => row.category)))
      .toEqual(new Set(['Groceries']));
  });

  test('sorts by amount and loads the rest of a long list', async ({ app }) => {
    await app.activity.open({ startDate: '2026-04-01', endDate: '2026-09-30' });
    await app.activity.sortBy('Amount');
    await expect.poll(async () => isDescending(amounts(await app.activity.rows()))).toBe(true);

    const total = await app.activity.count();
    const firstPage = (await app.activity.rows()).length;
    expect(firstPage).toBeLessThan(total);
    await app.activity.loadMore();
    await expect.poll(async () => (await app.activity.rows()).length).toBeGreaterThan(firstPage);
    expect(isDescending(amounts(await app.activity.rows()))).toBe(true);
  });

  test('recovers when the list cannot load', async ({ app, network }) => {
    await network.failNextRequest('GET', /\/api\/transactions$/, 500);
    await app.activity.open();
    await expect.poll(() => app.activity.loadError()).not.toBeNull();

    await app.activity.retryLoading();
    await expect.poll(async () => (await app.activity.rows()).length).toBeGreaterThan(0);
    expect(await app.activity.loadError()).toBeNull();
  });
});

test.describe('editing one transaction', () => {
  test('changes a category from the list and keeps it', async ({ app, backend }) => {
    await app.activity.open();
    await app.activity.setCategory(coffee.description, 'Restaurants');

    await expect.poll(() => categoryOf(app, coffee.description)).toBe('Restaurants');
    await expect
      .poll(async () => (await savedTransaction(backend, coffee.description)).category)
      .toBe('restaurants');

    await app.shell.reload();
    await expect.poll(() => categoryOf(app, coffee.description)).toBe('Restaurants');
  });

  test('adds a note that search then finds', async ({ app, backend }) => {
    await app.activity.open();
    await app.activity.openTransaction(books.description);
    await app.activity.edit({ note: 'Gift for Dana' });
    await expect.poll(() => app.activity.saveState()).toBe('saved');
    expect((await savedTransaction(backend, books.description)).note).toBe('Gift for Dana');

    await app.activity.closeDetails();
    await app.activity.search('gift for dana');
    await expect
      .poll(() => app.activity.rows())
      .toEqual([expect.objectContaining({ description: books.description, hasNote: true })]);
  });

  test('changes the owner', async ({ app, backend }) => {
    await app.activity.open();
    await app.activity.openTransaction(books.description);
    await app.activity.edit({ owner: 'Together' });
    await expect
      .poll(async () => (await savedTransaction(backend, books.description)).expenseOwnerType)
      .toBe('shared');
  });

  test('leaves a purchase out of reports', async ({ app, backend }) => {
    await app.activity.open();
    const before = await app.activity.totals();

    await app.activity.openTransaction(market.description);
    await app.activity.edit({ included: false });

    await expect
      .poll(async () => (await app.activity.totals()).spending)
      .toBeCloseTo(before.spending + market.amount, 0);
    expect((await savedTransaction(backend, market.description)).ignored).toBe(true);
  });

  test('moves a purchase to another month without touching its bank date', async ({
    app,
    backend,
  }) => {
    await app.activity.open();
    await app.activity.openTransaction(books.description);
    await app.activity.edit({ effectiveDate: `${LAST_MONTH}-31` });
    await expect
      .poll(async () => (await savedTransaction(backend, books.description)).effectiveDate)
      .toBe(`${LAST_MONTH}-31`);
    await expect
      .poll(async () => (await app.activity.rows()).map((row) => row.description))
      .not.toContain(books.description);

    await app.activity.open({ month: LAST_MONTH });
    await expect
      .poll(async () => (await app.activity.rows()).map((row) => row.description))
      .toContain(books.description);
    expect((await savedTransaction(backend, books.description)).date).toContain(books.date);
  });

  test('saves once when the reply to an edit is lost', async ({ app, backend, network }) => {
    await app.activity.open();
    const { resourceVersion } = await savedTransaction(backend, coffee.description);
    await network.loseNextResponse('POST', /\/api\/transactions\/\d+\/commands$/);

    await app.activity.setCategory(coffee.description, 'Restaurants');
    await expect.poll(() => app.activity.saveState()).toBe('failed');
    await app.activity.retrySave();

    await expect.poll(() => app.activity.saveState()).not.toBe('failed');
    const saved = await savedTransaction(backend, coffee.description);
    expect(saved).toMatchObject({
      category: 'restaurants',
      resourceVersion: resourceVersion + 1,
    });
  });

  test('keeps both edits after a conflict with another device', async ({ app, backend, guard }) => {
    guard.expectFailure(/\/api\/transactions\/\d+\/commands$/, 409);
    await app.activity.open();
    await app.activity.openTransaction(coffee.description);
    await editElsewhere(backend, coffee.description, { note: 'Written on the phone' });

    await app.activity.edit({ category: 'Restaurants' });
    await expect.poll(() => app.activity.saveState()).toBe('failed');
    await app.activity.retrySave();

    await expect.poll(() => app.activity.saveState()).toBe('saved');
    expect(await savedTransaction(backend, coffee.description)).toMatchObject({
      category: 'restaurants',
      note: 'Written on the phone',
    });
  });
});

test.describe('categorizing several transactions', () => {
  const [bakery, , cinema] = bulk;

  test('lets AI categorize the selected ones', async ({ app, backend }) => {
    await app.activity.open();
    await app.activity.select(bakery.description, cinema.description);
    await expect.poll(() => app.activity.selectedCount()).toBe(3);

    await app.activity.categorizeSelectedWithAi();
    await expect.poll(() => app.activity.bulkMessage()).toBe('3 transactions categorized');
    await expect.poll(() => categoryOf(app, bakery.description)).toBe('Cafe & Bar');
    await expect.poll(() => categoryOf(app, cinema.description)).toBe('Entertainment');
    await expect.poll(() => app.activity.selectedCount()).toBe(0);
    expect((await savedTransaction(backend, cinema.description)).category).toBe('entertainment');
  });

  test('sets one category on all of them', async ({ app, backend }) => {
    await app.activity.open();
    await app.activity.select(bakery.description);
    await app.activity.setSelectedCategory('Groceries');

    await expect.poll(() => categoryOf(app, bakery.description)).toBe('Groceries');
    await expect
      .poll(async () =>
        (await savedTransactions(backend, bakery.description)).map((row) => row.category),
      )
      .toEqual(['groceries', 'groceries']);
  });

  test('keeps the selection when AI is unavailable', async ({ app, network }) => {
    await network.failNextRequest('POST', /\/api\/ai\/recategorize$/, 503);
    await app.activity.open();
    await app.activity.select(bakery.description);
    await app.activity.categorizeSelectedWithAi();
    await expect.poll(() => app.activity.bulkMessage()).toBeTruthy();
    expect(await app.activity.selectedCount()).toBe(2);
    expect(await categoryOf(app, bakery.description)).toBe('Uncategorized');
  });
});

type App = Parameters<Parameters<typeof test>[2]>[0]['app'];

async function categoryOf(app: App, description: string) {
  return (await app.activity.rows()).find((row) => row.description === description)?.category;
}

function amounts(rows: { amount: number }[]) {
  return rows.map((row) => row.amount);
}

function isDescending(list: number[]) {
  return list.every((value, index) => index === 0 || value <= list[index - 1]!);
}
