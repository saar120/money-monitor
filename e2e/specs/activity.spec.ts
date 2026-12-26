import { editElsewhere, savedTransaction, savedTransactions } from '../support/data.ts';
import { sendDesktopCommand } from '../support/desktop.ts';
import { expect, known, LAST_MONTH, test, THIS_MONTH } from '../support/test.ts';

const { coffee, market, books, refund, bulk } = known;

test.describe('Activity in React', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'react');
  });

  test('selects the transaction shown after stepping down', async ({ app }) => {
    await app.activity.open();
    await app.activity.openTransaction(coffee.description);
    await app.shell.press('Escape');
    await expect.poll(() => app.activity.rowFocused(coffee.description)).toBe(true);
    await app.shell.press('Enter');
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(coffee.description);
    await app.shell.press('ArrowDown');
    const rows = await app.activity.rows();
    const next = rows[rows.findIndex((row) => row.description === coffee.description) + 1];
    expect(next).toBeDefined();
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(next?.description);
    await app.shell.press('x');
    await expect.poll(() => app.activity.selectedRows()).toEqual([next?.description]);
  });

  test('focuses the note only for the requested transaction', async ({ app }) => {
    await app.activity.open();
    await app.activity.openTransaction(coffee.description);
    await app.shell.press('n');
    await app.shell.type('Draft');
    await expect.poll(async () => (await app.activity.details())?.note).toBe('Draft');
    await app.shell.press('Escape');
    await app.activity.openTransaction(market.description);
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(market.description);
    await app.shell.press('x');
    await expect.poll(() => app.activity.selectedRows()).toEqual([market.description]);
  });

  test('restores the note before closing the drawer on Escape', async ({ app, page }) => {
    await page.setViewportSize({ width: 850, height: 800 });
    await app.activity.open();
    await app.activity.openTransaction(coffee.description);
    await app.activity.draft({ note: 'Discard' });
    await app.shell.press('Escape');
    await expect.poll(async () => (await app.activity.details())?.note).toBe('');
    await app.shell.press('Escape');
    await expect.poll(() => app.activity.details()).toBeNull();
  });

  test('waits for a retry after the second page fails', async ({ app, page, guard }) => {
    guard.expectFailure(/\/api\/transactions$/, 500);
    await app.activity.open({ startDate: '2026-04-01', endDate: '2026-09-30' });
    const first = (await app.activity.rows()).length;
    let attempts = 0;
    await page.route(
      (url) => url.pathname === '/api/transactions',
      (route) => {
        attempts++;
        return attempts === 1 ? route.fulfill({ status: 500 }) : route.fallback();
      },
    );
    await app.activity.loadMore();
    await expect.poll(() => app.activity.loadError()).not.toBeNull();
    expect((await app.activity.rows()).length).toBe(first);
    await app.activity.retryLoading();
    await expect.poll(async () => (await app.activity.rows()).length).toBeGreaterThan(first);
    expect(attempts).toBe(2);
  });

  test('opens the adjacent transaction after review', async ({ app }) => {
    await app.activity.open({ review: 'needed' });
    const rows = await app.activity.rows();
    expect(rows.length).toBeGreaterThan(1);
    await app.activity.openTransaction(known.review[0].description);
    const index = rows.findIndex((row) => row.description === known.review[0].description);
    const adjacent = rows[index + 1] ?? rows[index - 1];
    await app.activity.confirmReview();
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(adjacent?.description);
    await expect
      .poll(async () => (await app.activity.rows()).map((row) => row.description))
      .not.toContain(known.review[0].description);
  });
});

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
    expect(await app.activity.count()).toBe(0);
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
    expect(await app.activity.saveState()).toBe('none');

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

  test('saves once when the reply to an edit is lost', async ({ app, backend, network, page }) => {
    await app.activity.open();
    const { resourceVersion } = await savedTransaction(backend, coffee.description);
    const commandIds: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && /\/transactions\/\d+\/commands$/.test(request.url()))
        commandIds.push((request.postDataJSON() as { commandId: string }).commandId);
    });
    await network.loseNextResponse('POST', /\/api\/transactions\/\d+\/commands$/);

    await app.activity.setCategory(coffee.description, 'Restaurants');
    await expect.poll(() => app.activity.saveState()).toBe('failed');
    await app.activity.retrySave();

    await expect.poll(() => commandIds).toHaveLength(2);
    expect(commandIds[1]).toBe(commandIds[0]);
    await expect.poll(() => app.activity.saveState()).not.toBe('failed');
    expect(await savedTransaction(backend, coffee.description)).toMatchObject({
      category: 'restaurants',
      resourceVersion: resourceVersion + 1,
    });
  });

  test('saves after retry when an edit never reached the server', async ({
    app,
    backend,
    network,
  }) => {
    await app.activity.open();
    const before = await savedTransaction(backend, coffee.description);
    await network.dropNextRequest('POST', /\/api\/transactions\/\d+\/commands$/);

    await app.activity.setCategory(coffee.description, 'Restaurants');
    await expect.poll(() => app.activity.saveState()).toBe('failed');
    expect((await savedTransaction(backend, coffee.description)).category).toBe(before.category);

    await app.activity.retrySave();
    await expect.poll(() => app.activity.saveState()).not.toBe('failed');
    await expect
      .poll(async () => (await savedTransaction(backend, coffee.description)).category)
      .toBe('restaurants');
    await expect.poll(() => categoryOf(app, coffee.description)).toBe('Restaurants');
  });

  test('discards a failed edit without claiming it was saved', async ({
    app,
    backend,
    network,
    ui,
  }) => {
    test.skip(ui === 'vue', 'Vue has no Discard button');
    await app.activity.open();
    const before = await savedTransaction(backend, coffee.description);
    const beforeCategory = await categoryOf(app, coffee.description);
    await app.activity.openTransaction(coffee.description);
    await network.failNextRequest('POST', /\/api\/transactions\/\d+\/commands$/, 500);

    await app.activity.edit({ category: 'Restaurants' });
    await expect.poll(() => app.activity.saveState()).toBe('failed');
    await app.activity.discardSave();

    await expect.poll(() => app.activity.failedSaves()).toEqual([]);
    await expect.poll(() => categoryOf(app, coffee.description)).toBe(beforeCategory);
    expect((await app.activity.details())?.category).toBe(beforeCategory);
    expect(await app.activity.saveState()).toBe('none');
    expect((await savedTransaction(backend, coffee.description)).category).toBe(before.category);
  });

  test('keeps both edits after a conflict with another device', async ({ app, backend, guard }) => {
    guard.expectFailure(/\/api\/transactions\/\d+\/commands$/, 409);
    await app.activity.open();
    await app.activity.openTransaction(coffee.description);
    await editElsewhere(backend, coffee.description, { note: 'Written on the phone' });

    await app.activity.edit({ category: 'Restaurants' });
    await expect.poll(() => app.activity.saveState()).toBe('failed');
    expect(await app.activity.loadError()).toBeNull();
    await app.activity.retrySave();

    await expect.poll(() => app.activity.saveState()).toBe('saved');
    expect(await savedTransaction(backend, coffee.description)).toMatchObject({
      category: 'restaurants',
      note: 'Written on the phone',
    });
  });

  test('keeps edits made during a slow save, also after opening another row', async ({
    app,
    backend,
    network,
  }) => {
    await app.activity.open();
    await app.activity.openTransaction(coffee.description);

    const firstSave = await network.holdResponse('POST', /\/api\/transactions\/\d+\/commands$/);
    await app.activity.edit({ category: 'Restaurants' });
    await firstSave.arrived;

    await app.activity.edit({ owner: 'Together', included: false });
    await app.activity.openTransaction(books.description);
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(books.description);

    await firstSave.release();
    await expect
      .poll(() => savedTransaction(backend, coffee.description))
      .toMatchObject({
        category: 'restaurants',
        expenseOwnerType: 'shared',
        ignored: true,
      });
    await expect.poll(() => categoryOf(app, coffee.description)).toBe('Restaurants');
  });

  test('ends with the first category when changed and changed back during a slow save', async ({
    app,
    backend,
    network,
  }) => {
    await app.activity.open();
    const { resourceVersion } = await savedTransaction(backend, market.description);
    await app.activity.openTransaction(market.description);

    const firstSave = await network.holdResponse('POST', /\/api\/transactions\/\d+\/commands$/);
    await app.activity.edit({ category: 'Shopping' });
    await firstSave.arrived;

    await app.activity.edit({ category: 'Groceries' });
    await firstSave.release();

    await expect
      .poll(() => savedTransaction(backend, market.description))
      .toMatchObject({
        category: 'groceries',
        resourceVersion: resourceVersion + 2,
      });
    await expect.poll(() => categoryOf(app, market.description)).toBe('Groceries');
  });

  test('keeps a failed save visible with the merchant name after opening another row and saves on retry', async ({
    app,
    backend,
    network,
  }) => {
    await app.activity.open();
    await app.activity.openTransaction(coffee.description);
    await network.failNextRequest('POST', /\/api\/transactions\/\d+\/commands$/, 500);

    await app.activity.edit({ category: 'Restaurants' });
    await expect.poll(() => app.activity.saveState()).toBe('failed');

    await app.activity.openTransaction(books.description);
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(books.description);
    await expect.poll(() => app.activity.failedSaves()).toContain(coffee.description);
    expect(await app.activity.loadError()).toBeNull();

    await app.activity.retrySave(coffee.description);
    await expect.poll(() => app.activity.failedSaves()).toEqual([]);
    await expect
      .poll(async () => (await savedTransaction(backend, coffee.description)).category)
      .toBe('restaurants');
    await expect.poll(() => categoryOf(app, coffee.description)).toBe('Restaurants');
  });

  test('confirms a transaction that needs review from its details', async ({ app, backend }) => {
    const [workshop] = known.review;
    await app.activity.open();
    await expect
      .poll(
        async () =>
          (await app.activity.rows()).find((row) => row.description === workshop.description)
            ?.needsReview,
      )
      .toBe(true);

    await app.activity.openTransaction(workshop.description);
    await expect.poll(async () => (await app.activity.details())?.needsReview).toBe(true);
    await app.activity.confirmReview();

    await expect.poll(async () => (await app.activity.details())?.needsReview).toBe(false);
    await expect
      .poll(
        async () =>
          (await app.activity.rows()).find((row) => row.description === workshop.description)
            ?.needsReview,
      )
      .toBe(false);
    await expect.poll(() => app.activity.saveState()).toBe('saved');
    expect(await savedTransaction(backend, workshop.description)).toMatchObject({
      needsReview: false,
      category: 'shopping',
    });
  });

  test('keeps an unfinished note or effective date when leaving details, and drops it on Escape', async ({
    app,
    backend,
  }) => {
    await app.activity.open();

    // Escape drops an unfinished note.
    await app.activity.openTransaction(coffee.description);
    await app.activity.draft({ note: 'Drop this note' });
    await app.shell.press('Escape');
    await expect.poll(async () => (await app.activity.details())?.note ?? '').toBe('');
    await app.activity.openTransaction(market.description);
    expect((await savedTransaction(backend, coffee.description)).note).toBeNull();

    // Escape drops an unfinished effective date.
    await app.activity.openTransaction(coffee.description);
    await app.activity.draft({ effectiveDate: `${LAST_MONTH}-31` });
    await app.shell.press('Escape');
    await expect.poll(async () => (await app.activity.details())?.effectiveDate ?? '').toBe('');
    await app.activity.openTransaction(market.description);
    expect((await savedTransaction(backend, coffee.description)).effectiveDate).toBeNull();

    // Leaving the details keeps an unfinished note.
    await app.activity.openTransaction(coffee.description);
    await app.activity.draft({ note: 'Kept on leaving' });
    await app.activity.openTransaction(market.description);
    await expect
      .poll(async () => (await savedTransaction(backend, coffee.description)).note)
      .toBe('Kept on leaving');

    // Leaving the details keeps an unfinished effective date.
    await app.activity.openTransaction(books.description);
    await app.activity.draft({ effectiveDate: `${LAST_MONTH}-31` });
    await app.activity.openTransaction(market.description);
    await expect
      .poll(async () => (await savedTransaction(backend, books.description)).effectiveDate)
      .toBe(`${LAST_MONTH}-31`);
    await expect
      .poll(async () => (await app.activity.rows()).map((row) => row.description))
      .not.toContain(books.description);
  });
});

test.describe('categorizing several transactions', () => {
  const [bakery, , cinema] = bulk;

  test('selects every row in between with Shift and a click', async ({ app }) => {
    await app.activity.open();
    const listed = (await app.activity.rows()).map((row) => row.description);
    const first = listed.indexOf(books.description);
    const last = listed.indexOf(market.description);
    const [from, to] = first < last ? [first, last] : [last, first];
    const span = listed.slice(from, to + 1);
    expect(span.length).toBeGreaterThanOrEqual(4);

    await app.activity.select(span[0]!);
    await app.activity.selectWithShift(span.at(-1)!);
    await expect.poll(() => app.activity.selectedRows()).toEqual(span);
    expect(await app.activity.selectedCount()).toBe(span.length);

    await app.shell.press('Escape');
    await expect.poll(() => app.activity.selectedCount()).toBe(0);

    await app.activity.select(span.at(-1)!);
    await app.activity.selectWithShift(span[0]!);
    await expect.poll(() => app.activity.selectedRows()).toEqual(span);
  });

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

  test('holds the selection still while AI works', async ({ app, network, ui }) => {
    test.skip(ui === 'vue', 'React keeps the rows clickable and ignores them');
    await app.activity.open();
    await app.activity.select(bakery.description);
    const answer = await network.holdResponse('POST', /\/api\/ai\/recategorize$/);
    await app.activity.categorizeSelectedWithAi();
    await answer.arrived;

    await app.activity.select(cinema.description);
    await app.shell.press('Escape');
    expect(await app.activity.selectedCount()).toBe(2);

    await answer.release();
    await expect.poll(() => app.activity.selectedCount()).toBe(0);
  });

  test('keeps net cash flow on screen in a narrow window', async ({ app, page, ui }) => {
    test.skip(ui === 'vue', 'React shows it in the header when the rail is gone');
    await page.setViewportSize({ width: 1000, height: 700 });
    await app.activity.open();
    await expect(page.locator('[data-total="net ILS"]').filter({ visible: true })).toBeVisible();
  });
});

for (const { platform, modifier } of [
  { platform: 'darwin' as const, modifier: 'Meta' },
  { platform: 'win32' as const, modifier: 'Control' },
]) {
  test.describe(`in the desktop app on ${platform}`, () => {
    test.use({ desktop: { platform } });

    test('focuses search with Find and opens Settings from the menu', async ({ app, page }) => {
      await app.activity.open();
      await app.shell.press(`${modifier}+f`);
      await expect.poll(() => app.activity.searchFocused()).toBe(true);
      await app.shell.type(books.description);
      await expect.poll(async () => (await app.activity.rows()).length).toBe(1);

      await app.shell.press('Escape');
      await expect.poll(() => app.activity.searchFocused()).toBe(true);
      await expect.poll(() => app.activity.month()).toBe(THIS_MONTH);

      await sendDesktopCommand(page, 'settings');
      await expect.poll(() => app.shell.currentDestination()).toBe('settings');
    });
  });
}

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
