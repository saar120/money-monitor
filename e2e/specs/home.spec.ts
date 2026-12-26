import { editElsewhere } from '../support/data.ts';
import type { Backend } from '../support/backend.ts';
import { bank, expect, known, LAST_MONTH, test, THIS_MONTH, TODAY } from '../support/test.ts';

const { books, market, refund, review } = known;
const soFar = { startDate: `${THIS_MONTH}-01`, endDate: TODAY };
const lastMonth = { startDate: `${LAST_MONTH}-01`, endDate: `${LAST_MONTH}-31` };

test.describe('the month at a glance', () => {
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

  test('every figure leads to what is behind it', async ({ app, backend, ui }) => {
    const behind = await reported(backend, lastMonth);
    const { total: netWorth } = await backend.get<{ total: number }>('/net-worth');

    await app.home.open({ month: LAST_MONTH });
    await expect
      .poll(() => app.home.figures())
      .toEqual({
        spending: behind.spending,
        income: behind.income,
        cashFlow: expect.closeTo(behind.income - behind.spending, 2),
        // The React Home leaves net worth to its own page.
        netWorth: ui === 'vue' ? expect.closeTo(netWorth, 2) : null,
      });

    const received = await reported(backend, { ...lastMonth, minAmount: '0.01' });
    await app.home.openFigure('income');
    await expect.poll(() => app.activity.count()).toBe(received.count);
    expect(await app.activity.totals()).toEqual({ income: behind.income, spending: 0 });

    await app.home.open({ month: LAST_MONTH });
    await app.home.openFigure('cashFlow');
    await expect.poll(() => app.shell.location().pathname).toBe('/cash-flow');
    expect(app.shell.location().searchParams.get('month')).toBe(LAST_MONTH);

    if (ui === 'react') return;
    await app.home.open({ month: LAST_MONTH });
    await app.home.openFigure('netWorth');
    await expect.poll(() => app.shell.currentDestination()).toBe('net-worth');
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

  test('monthly budget pace agrees with the Budgets page', async ({ app, backend, ui }) => {
    test.skip(ui === 'react', 'The React Home has no budgets panel, only what is left.');
    // A yearly budget must stay out of Home's monthly pace totals.
    await backend.send('POST', '/budgets', {
      name: 'Annual travel',
      amount: 12_000,
      period: 'yearly',
      categoryNames: ['travel'],
      alertThreshold: 80,
      alertEnabled: true,
    });

    await app.home.open();
    await expect.poll(() => app.home.budgetPace()).not.toBeNull();
    const pace = (await app.home.budgetPace())!;

    await app.home.openBudgets();
    await expect.poll(() => app.shell.currentDestination()).toBe('budgets');
    expect(app.shell.location().searchParams.get('month')).toBe(THIS_MONTH);
    await expect.poll(() => app.shell.busy()).toBe(false);
    await expect.poll(async () => (await app.budgets.rows()).length).toBeGreaterThan(0);

    const totals = await app.budgets.totals();
    expect(pace.planned).toBeCloseTo(totals.limit, 2);
    expect(pace.remaining).toBeCloseTo(totals.left, 2);
    expect(pace.percent).toBe(Math.round((totals.spent / totals.limit) * 100));
  });

  test('left in budgets agrees with the Budgets page', async ({ app }) => {
    await app.home.open();
    const left = await app.home.leftInBudgets();

    await app.home.openBudgets();
    await expect.poll(() => app.shell.currentDestination()).toBe('budgets');
    await expect.poll(async () => (await app.budgets.rows()).length).toBeGreaterThan(0);
    expect(left).toBeCloseTo((await app.budgets.totals()).left, 2);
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

  test('reads how much was spent by any day of the month', async ({ app, backend, ui }) => {
    // While budgets run, the React line shows what is left of them, so it is read a month back.
    const vue = ui === 'vue';
    const byThe11th = await reported(
      backend,
      vue ? { ...soFar, endDate: market.date } : { ...lastMonth, endDate: `${LAST_MONTH}-11` },
    );
    await app.home.open(vue ? {} : { month: LAST_MONTH });
    expect(await app.home.spendingByDay(11)).toBeCloseTo(byThe11th.spending, 2);
  });

  test('opens a recent transaction', async ({ app }) => {
    await app.home.open();
    await app.home.openRecentTransaction(books.description);
    await expect
      .poll(() => app.activity.details())
      .toMatchObject({ description: books.description, amount: books.amount });
  });

  test('keeps what loaded when part of the data fails', async ({ app, network, ui }) => {
    await network.failNextRequest('GET', /\/api\/transactions\/summary$/, 500);
    await app.home.open();

    expect(await app.home.failedToLoad()).toBe(true);
    // Unknown must not read as nothing spent.
    expect(await app.home.figures()).toEqual({
      spending: null,
      income: null,
      cashFlow: null,
      netWorth: ui === 'vue' ? expect.any(Number) : null,
    });
    expect(await app.home.recentTransactions()).not.toEqual([]);

    await app.home.retryLoading();
    await expect.poll(async () => (await app.home.figures()).spending).toBeGreaterThan(0);
    expect(await app.home.failedToLoad()).toBe(false);
  });
});

test('does not pass off unknown coming charges as none', async ({ app, network, ui }) => {
  test.skip(ui === 'vue', 'The Vue Home has no such figure.');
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

  test('reports a failed review list even when the count loads', async ({
    app,
    network,
    page,
    ui,
  }) => {
    test.skip(ui === 'vue', 'Only React loads the review list on Home');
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

  test('tells what was added since the last visit', async ({ app, backend, ui }) => {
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
        spent: ui === 'vue' ? expect.closeTo(added.spent, 2) : null,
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
