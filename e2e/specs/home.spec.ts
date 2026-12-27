import { editElsewhere } from '../support/data.ts';
import type { Backend } from '../support/backend.ts';
import { bank, expect, known, LAST_MONTH, test, THIS_MONTH, TODAY } from '../support/test.ts';

const { books, market, refund, review } = known;
const soFar = { startDate: `${THIS_MONTH}-01`, endDate: TODAY };
const lastMonth = { startDate: `${LAST_MONTH}-01`, endDate: `${LAST_MONTH}-31` };

test.describe('the month at a glance', () => {
  test('Home starts in Pace and remembers the last view across reloads', async ({ app, page }) => {
    const { home } = app;
    await home.open();
    expect(await home.boardView()).toBe('Pace');
    await home.showCalendar();
    await page.reload();
    expect(await home.boardView()).toBe('Calendar');
    await home.showPace();
    await page.reload();
    expect(await home.boardView()).toBe('Pace');
  });

  test('spending agrees with the transactions behind it', async ({ app, backend }) => {
    // Neither belongs in this month's spending: one is excluded, the other counts later.
    await editElsewhere(backend, market.description, { ignored: true });
    await editElsewhere(backend, books.description, { effectiveDate: `${THIS_MONTH}-28` });
    const behind = await reported(backend, { ...soFar, maxAmount: '-0.01' });

    await app.home.open();
    await expect.poll(async () => (await app.home.figures()).spending).toBe(behind.spending);

    await app.home.openFigure('spending');
    await expect.poll(() => app.activity.count()).toBe(behind.count);
    expect(await app.activity.totals()).toEqual({ income: 0, spending: behind.spending });
    const listed = (await app.activity.rows()).map((row) => row.description);
    expect(listed).not.toContain(market.description);
    expect(listed).not.toContain(books.description);
  });

  test('a category total counts refunds and opens its transactions', async ({ app, backend }) => {
    await editElsewhere(backend, refund.description, { category: 'utilities' });
    const behind = await reported(backend, { ...soFar, category: 'utilities' });
    expect(behind.income).toBe(refund.amount);

    await app.home.open();
    await expect
      .poll(() => app.home.topCategories())
      .toContainEqual({
        category: 'Utilities',
        amount: expect.closeTo(behind.spending - behind.income, 2),
      });

    await app.home.openCategory('Utilities');
    await expect.poll(() => app.activity.count()).toBe(behind.count);
    expect(await app.activity.totals()).toEqual({
      income: behind.income,
      spending: behind.spending,
    });
  });

  test('every figure leads to what is behind it', async ({ app, backend }) => {
    const behind = await reported(backend, lastMonth);

    await app.home.open({ month: LAST_MONTH });
    await expect
      .poll(() => app.home.figures())
      .toEqual({
        spending: behind.spending,
        income: behind.income,
        cashFlow: expect.closeTo(behind.income - behind.spending, 2),
        // The React Home leaves net worth to its own page.
        netWorth: null,
      });

    const received = await reported(backend, { ...lastMonth, minAmount: '0.01' });
    await app.home.openFigure('income');
    await expect.poll(() => app.activity.count()).toBe(received.count);
    expect(await app.activity.totals()).toEqual({ income: behind.income, spending: 0 });

    await app.home.open({ month: LAST_MONTH });
    await app.home.openFigure('cashFlow');
    await expect.poll(() => app.shell.location().pathname).toBe('/cash-flow');
    expect(app.shell.location().searchParams.get('month')).toBe(LAST_MONTH);
  });

  test('another month changes the numbers', async ({ app, backend }) => {
    const now = await reported(backend, soFar);
    const sameDaysBefore = await reported(backend, {
      ...lastMonth,
      endDate: `${LAST_MONTH}-15`,
    });
    const before = await reported(backend, lastMonth);

    await app.home.open();
    await expect.poll(async () => (await app.home.figures()).spending).toBe(now.spending);
    expect(await app.home.comparedWithLastMonth()).toBeCloseTo(
      now.spending - sameDaysBefore.spending,
      2,
    );

    await app.home.previousMonth();
    await expect.poll(() => app.home.month()).toBe(LAST_MONTH);
    await expect
      .poll(() => app.home.figures())
      .toMatchObject({ spending: before.spending, income: before.income });
  });

  test('shows the month chosen last when an earlier month reply arrives late', async ({
    app,
    backend,
    network,
  }) => {
    const july = await reported(backend, { startDate: '2026-07-01', endDate: '2026-07-31' });
    const august = await reported(backend, lastMonth);
    expect(july.spending).not.toBe(august.spending);

    await app.home.open();
    const slowAugust = await network.holdResponse('GET', /\/api\/transactions\/summary$/);
    await app.home.previousMonth();
    await slowAugust.arrived;

    await app.home.previousMonth();
    await expect.poll(() => app.home.month()).toBe('2026-07');
    await expect.poll(() => app.shell.busy()).toBe(false);
    await expect
      .poll(() => app.home.figures())
      .toMatchObject({ spending: july.spending, income: july.income });

    await slowAugust.release();
    expect(await app.home.month()).toBe('2026-07');
    expect(await app.home.figures()).toMatchObject({
      spending: july.spending,
      income: july.income,
    });
  });

  test('free cash agrees with the Mac and saved opens deposits and withdrawals', async ({
    app,
    backend,
  }) => {
    const { free } = await backend.get<{ free: number }>(
      '/home-finance?startDate=' + soFar.startDate,
    );
    await app.home.open();
    await expect.poll(() => app.home.freeCash()).toBe(free);
    await app.home.openSavings();
    await expect.poll(() => app.shell.currentDestination()).toBe('activity');
    const savings = await reported(backend, { ...soFar, category: 'savings' });
    await expect.poll(() => app.activity.count()).toBe(savings.count);
  });

  test("one person's money and everyone else's add up", async ({ app }) => {
    await app.home.open();
    const everyone = await app.home.figures();

    await app.home.showOwner('Member 1');
    await expect
      .poll(async () => (await app.home.figures()).spending)
      .toBeLessThan(everyone.spending!);
    const first = await app.home.figures();
    await app.home.showOwner('Member 2');
    await expect
      .poll(async () => (await app.home.figures()).spending)
      .toBeCloseTo(everyone.spending! - first.spending!, 2);
    expect((await app.home.figures()).netWorth).toBe(everyone.netWorth);

    const { spending } = await app.home.figures();
    await app.home.openFigure('spending');
    await expect.poll(() => app.activity.count()).toBeGreaterThan(0);
    expect((await app.activity.totals()).spending).toBe(spending);
  });

  test('scrubs posted cash by reporting date', async ({ app, backend }) => {
    const { daily } = await backend.get<{ daily: { value: number }[] }>(
      '/home-finance?startDate=' + lastMonth.startDate,
    );
    await app.home.open({ month: LAST_MONTH });
    expect(await app.home.cashByDay(11)).toBeCloseTo(daily[11]!.value, 2);
  });

  test('opens a recent transaction', async ({ app }) => {
    await app.home.open();
    await app.home.openRecentTransaction(books.description);
    await expect
      .poll(() => app.activity.details())
      .toMatchObject({ description: books.description, amount: books.amount });
  });

  test('keeps what loaded when part of the data fails', async ({ app, network }) => {
    await network.failNextRequest('GET', /\/api\/transactions\/summary$/, 500);
    await app.home.open();

    expect(await app.home.failedToLoad()).toBe(true);
    // Unknown must not read as nothing spent.
    expect(await app.home.figures()).toEqual({
      spending: null,
      income: null,
      cashFlow: null,
      netWorth: null,
    });
    expect(await app.home.recentTransactions()).not.toEqual([]);

    await app.home.retryLoading();
    await expect.poll(async () => (await app.home.figures()).spending).toBeGreaterThan(0);
    expect(await app.home.failedToLoad()).toBe(false);
  });
});

test('does not pass off unknown coming charges as none', async ({ app, network }) => {
  await network.failNextRequest('GET', /\/api\/recurring-payments$/, 500);
  await app.home.open();

  expect(await app.home.failedToLoad()).toBe(true);
  expect(await app.home.stillComing()).toBeNull();

  await app.home.retryLoading();
  await expect.poll(() => app.home.stillComing()).toBeGreaterThan(0);
});

test.describe('what needs attention', () => {
  test('leads to the transactions that need review', async ({ app }) => {
    const [workshop, kiosk] = review;
    await app.home.open();
    await expect
      .poll(() => app.home.attention())
      .toEqual({
        toReview: review.length + 1,
        budgets: [],
        staleAccounts: 0,
        sinceLastVisit: null,
        incomplete: false,
      });

    await app.home.resolve('review');
    await expect.poll(() => app.shell.currentDestination()).toBe('review');
    await expect
      .poll(async () => (await app.review.queue()).map((item) => item.description))
      .toContain(workshop.description);

    await app.home.open();
    await app.home.reviewTransaction(kiosk.description);
    await expect
      .poll(async () => (await app.review.current())?.description)
      .toBe(kiosk.description);
  });

  test('points to budgets and accounts that need care', async ({ app, backend }) => {
    const { budgets } = await backend.get<{ budgets: { id: number; name: string }[] }>('/budgets');
    const groceries = budgets.find((budget) => budget.name === 'Groceries')!;
    await backend.send('PATCH', `/budgets/${groceries.id}`, { amount: 100 });
    const { accounts } = await backend.get<{ accounts: { id: number }[] }>('/accounts');
    await backend.send('PUT', `/accounts/${accounts[0]!.id}`, { stalenessDays: 1 });

    await app.home.open();
    await expect
      .poll(() => app.home.attention())
      .toMatchObject({ budgets: ['Groceries'], staleAccounts: 1 });

    await app.home.resolve('budgets');
    await expect.poll(() => app.shell.currentDestination()).toBe('budgets');
    await app.home.open();
    await app.home.resolve('staleAccounts');
    await expect.poll(() => app.shell.currentDestination()).toBe('accounts');
  });

  test('reports a failed review list even when the count loads', async ({ app, network, page }) => {
    await network.failNextRequest('GET', /\/api\/transactions$/, 500);
    await page.route(
      (url) => url.pathname === '/api/transactions' && !url.searchParams.has('needsReview'),
      (route) => route.continue(),
    );
    await app.home.open();
    await expect(page.getByText('Could not check reviews')).toBeVisible();
  });

  test('does not say all is well when it could not check', async ({ app, network }) => {
    // The navigation asks for the same count, so both requests fail.
    for (let request = 0; request < 2; request++)
      await network.failNextRequest('GET', /\/needs-review\/count$/, 500);
    await app.home.open();
    await expect.poll(() => app.home.attention()).toMatchObject({ toReview: 0, incomplete: true });

    await app.home.retryLoading();
    await expect
      .poll(() => app.home.attention())
      .toMatchObject({ toReview: review.length + 1, incomplete: false });
  });

  test('tells what was added since the last visit', async ({ app, backend }) => {
    // SQLite stamps new rows with the real time, so everything counts as added after the first visit.
    const added = await backend.get<{ transactions: number; spent: number }>(
      `/transactions/since?since=${TODAY}T07:00:00.000Z`,
    );
    await app.home.open();
    expect((await app.home.attention()).sinceLastVisit).toBeNull();

    await app.home.open();
    await expect
      .poll(async () => (await app.home.attention()).sinceLastVisit)
      .toEqual({
        transactions: added.transactions,
        spent: null,
      });
    await app.home.resolve('sinceLastVisit');
    await expect.poll(() => app.shell.currentDestination()).toBe('activity');
    // What was added can carry any date, so the link must not narrow them to the month.
    expect(app.shell.location().searchParams.get('startDate')).toBeNull();
  });
});

test('shows new purchases when a sync finishes', async ({ app, backend }) => {
  const { account } = await backend.send<{ account: { id: number } }>('POST', '/accounts', {
    companyId: 'hapoalim',
    displayName: 'Family bank',
    credentials: { userCode: 'e2e', password: 'right' },
  });
  await app.home.open();
  const before = (await app.home.figures()).spending!;

  await backend.send('POST', `/scrape/${account.id}`);
  const purchases = bank.newTransactions.reduce((sum, { amount }) => sum - amount, 0);
  await expect
    .poll(async () => (await app.home.figures()).spending)
    .toBeCloseTo(before + purchases, 2);
});

test.describe(() => {
  test.use({ world: 'firstRun' });

  test('a new household starts by adding an account', async ({ app, backend }) => {
    await backend.send('POST', '/settings', { ONBOARDING_COMPLETED: true });
    await app.home.open();
    await expect.poll(() => app.home.asksForFirstAccount()).toBe(true);

    await app.home.addFirstAccount();
    // By address: the add dialog that opens there covers the navigation.
    await expect.poll(() => app.shell.location().pathname).toBe('/accounts');
  });
});

/** Saved transactions that count in reports, straight from the API. */
async function reported(backend: Backend, filters: Record<string, string>) {
  const query = new URLSearchParams({ ...filters, ignored: 'false', status: 'completed' });
  const { pagination, totals } = await backend.get<{
    pagination: { total: number };
    totals: { income: number; expense: number }[];
  }>(`/transactions?${query}`);
  const [shekels = { income: 0, expense: 0 }] = totals;
  return {
    count: pagination.total,
    income: cents(shekels.income),
    spending: cents(shekels.expense),
  };
}

function cents(amount: number) {
  return Math.round(amount * 100) / 100;
}

test.describe('Rewind', () => {
  for (const pace of [false, true]) {
    test(`holding Space follows the hand in ${pace ? 'Pace' : 'Calendar'} and restores the picked day`, async ({
      app,
      page,
      backend,
    }) => {
      const expected = await reported(backend, { ...soFar, endDate: books.date });
      const home = app.home;
      await home.open();
      await home.showCalendar();
      await home.chooseDay(11);
      const previous = await home.recentTransactions();
      if (pace) await home.showPace();
      await home.pointAtDay(11, pace);
      const before = await home.figures();
      await page.keyboard.down('Space');
      await expect.poll(() => home.rewindDay()).toBe(11);
      for (let index = 0; index < 20; index++)
        await home.pointAtDay(index === 19 ? 13 : 1 + (index % 14), pace);
      await expect
        .poll(() => home.figures())
        .toMatchObject({ spending: expected.spending, income: expected.income });
      await expect
        .poll(() => home.recentTransactions())
        .toContainEqual({ description: books.description, amount: books.amount });
      expect(await home.recentTransactions()).not.toContainEqual({
        description: market.description,
        amount: market.amount,
      });
      await page.keyboard.up('Space');
      await expect.poll(() => home.rewindDay()).toBeNull();
      expect(await home.figures()).toEqual(before);
      expect(await home.recentTransactions()).toEqual(previous);
    });
  }
  test('the clock steps through the month without asking the server', async ({
    app,
    page,
    backend,
  }) => {
    const home = app.home;
    await home.open({ month: LAST_MONTH });
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/')) requests.push(request.url());
    });
    await home.startRewind();
    for (const [key, day] of [
      ['ArrowLeft', 30],
      ['PageDown', 23],
      ['ArrowRight', 24],
      ['Home', 1],
      ['PageUp', 8],
      ['End', 31],
      ['Escape', null],
    ] as const) {
      await page.keyboard.press(key);
      await expect.poll(() => home.rewindDay()).toBe(day);
    }
    expect(requests).toEqual([]);
    await home.startRewind();
    await home.dragToDay(11, 31);
    await expect.poll(() => home.rewindDay()).toBe(11);
    const earlier = await reported(backend, { ...lastMonth, endDate: `${LAST_MONTH}-11` });
    await expect
      .poll(() => home.figures())
      .toMatchObject({ spending: earlier.spending, income: earlier.income });
  });
  test('Space belongs to the focused day or search field', async ({ app }) => {
    await app.home.open();
    await app.home.showCalendar();
    await app.home.chooseDay(11, true);
    expect(await app.home.rewindDay()).toBeNull();
    expect(await app.home.recentTransactions()).toContainEqual({
      description: market.description,
      amount: market.amount,
    });
    expect(await app.home.searchWithSpace()).toBe('two ');
    expect(await app.home.rewindDay()).toBeNull();
  });
  test('losing the window ends a hold and its release leaves the next slider alone', async ({
    app,
    page,
  }) => {
    await app.home.open();
    await app.shell.goTo('activity');
    await app.shell.goTo('home');
    await app.home.pointAtDay(15, true);
    await page.keyboard.down('Space');
    await expect.poll(() => app.home.rewindDay()).toBe(15);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect.poll(() => app.home.rewindDay()).toBeNull();
    await app.home.startRewind();
    await page.keyboard.up('Space');
    expect(await app.home.rewindDay()).toBe(15);
  });
  test.describe(() => {
    test.use({ language: 'he' });
    test('the right arrow goes back in Hebrew', async ({ app, page }) => {
      await app.home.open();
      await app.home.pointAtDay(11, true);
      await page.keyboard.down('Space');
      await expect.poll(() => app.home.rewindDay()).toBe(11);
      await page.keyboard.up('Space');
      await app.home.viaShortcuts();
      await expect.poll(() => app.home.rewindDay()).toBe(15);
      await app.home.dragToDay(10, 30);
      await expect.poll(() => app.home.rewindDay()).toBe(10);
      await page.keyboard.press('End');
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => app.home.rewindDay()).toBe(14);
      await page.keyboard.press('ArrowLeft');
      await expect.poll(() => app.home.rewindDay()).toBe(15);
      await page.keyboard.press('Escape');
      await expect.poll(() => app.home.rewindFocus()).toBe(true);
    });
  });
  test('reduced motion cuts the marks and bar', async ({ app, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await app.home.open();
    await app.home.startRewind();
    await page.keyboard.press('Home');
    await expect.poll(() => app.home.rewindDay()).toBe(1);
    expect(new Set(await app.home.rewindMotion())).toEqual(new Set(['0s']));
  });
});
