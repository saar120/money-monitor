import type { Backend } from '../support/backend.ts';
import { editElsewhere, reportedTransactions, savedTransaction } from '../support/data.ts';
import { expect, known, LAST_MONTH, test, THIS_MONTH, TODAY } from '../support/test.ts';

const { lastMonthMarket, books, subscription } = known;

test.describe('where the money went', () => {
  test('follows spending from a category to a merchant to one purchase, and back', async ({
    app,
    backend,
  }) => {
    const groceries = {
      name: 'Groceries',
      amount: await spentOn(backend, 'groceries', LAST_MONTH),
    };
    const purchase = {
      description: lastMonthMarket.description,
      amount: lastMonthMarket.amount,
    };
    const merchant = { name: purchase.description, amount: purchase.amount };

    await app.explore.open(LAST_MONTH);
    await expect
      .poll(() => app.explore.overview())
      .toMatchObject({ month: LAST_MONTH, categories: expect.arrayContaining([groceries]) });

    await app.explore.openCategory(groceries.name);
    await expect
      .poll(() => app.explore.category())
      .toMatchObject({
        month: LAST_MONTH,
        ...groceries,
        merchants: expect.arrayContaining([merchant]),
        recent: expect.arrayContaining([purchase]),
      });

    await app.explore.openMerchant(merchant.name);
    await expect
      .poll(() => app.explore.merchant())
      .toMatchObject({ month: LAST_MONTH, ...merchant, transactions: [purchase] });

    await app.explore.openTransaction(purchase.description);
    await expect.poll(() => app.activity.details()).toMatchObject(purchase);

    await app.shell.back();
    await expect
      .poll(() => app.explore.merchant())
      .toMatchObject({ month: LAST_MONTH, ...merchant });
    await app.shell.back();
    await expect
      .poll(() => app.explore.category())
      .toMatchObject({ month: LAST_MONTH, ...groceries });
    await app.shell.back();
    await expect.poll(async () => (await app.explore.overview())?.month).toBe(LAST_MONTH);
  });

  test('shows what was spent on every category, net of refunds', async ({ app, backend }) => {
    const labels = await categoryLabels(backend);
    const thisMonth = await reportedTransactions(backend, `${THIS_MONTH}-01`, TODAY);
    const categories = [...new Set(thisMonth.map((row) => row.category))]
      .filter((category) => category !== 'income')
      .map((category) => ({
        name: labels.get(category) ?? 'Uncategorized',
        amount: sum(thisMonth.filter((row) => row.category === category)),
      }))
      .sort((a, b) => a.amount - b.amount);
    const months = ['2026-09', '2026-08', '2026-07', '2026-06', '2026-05', '2026-04'];
    const recentMonths = await Promise.all(
      months.map(async (month) => ({ month, amount: sum(charges(await monthOf(backend, month))) })),
    );

    await app.explore.open();
    await expect
      .poll(() => app.explore.overview())
      .toMatchObject({
        month: THIS_MONTH,
        spent: -sum(charges(thisMonth)),
        categories,
        recentMonths,
      });
  });

  test('keeps the chosen month on the way down and back up', async ({ app, backend }) => {
    const merchant = { name: subscription.name, amount: -subscription.amount };
    const monthBefore = '2026-07';

    await app.explore.open();
    await app.explore.previousMonth();
    await expect.poll(async () => (await app.explore.overview())?.month).toBe(LAST_MONTH);
    await app.explore.openCategory('Subscriptions');
    await app.explore.openMerchant(merchant.name);
    await expect
      .poll(() => app.explore.merchant())
      .toMatchObject({ month: LAST_MONTH, ...merchant, change: 0 });

    await app.explore.previousMonth();
    await expect
      .poll(() => app.explore.merchant())
      .toMatchObject({ month: monthBefore, ...merchant });

    const subscriptions = {
      name: 'Subscriptions',
      amount: await spentOn(backend, 'subscriptions', monthBefore),
    };
    await app.explore.up();
    await expect
      .poll(() => app.explore.category())
      .toMatchObject({ month: monthBefore, ...subscriptions });
    await app.explore.up();
    await expect
      .poll(() => app.explore.overview())
      .toMatchObject({ month: monthBefore, categories: expect.arrayContaining([subscriptions]) });
  });

  test('counts a purchase in the month it was moved to, and not at all once excluded', async ({
    app,
    backend,
  }) => {
    const purchase = { name: books.description, amount: books.amount };
    const before = await spentOn(backend, 'shopping', LAST_MONTH);
    await editElsewhere(backend, books.description, { effectiveDate: `${LAST_MONTH}-20` });

    await app.explore.open(LAST_MONTH);
    await app.explore.openCategory('Shopping');
    await expect
      .poll(() => app.explore.category())
      .toMatchObject({
        amount: money(before + books.amount),
        merchants: expect.arrayContaining([purchase]),
      });

    await editElsewhere(backend, books.description, { ignored: true });
    await app.shell.reload();
    await expect.poll(async () => (await app.explore.category())?.amount).toBe(before);
    expect((await app.explore.category())!.merchants).not.toContainEqual(purchase);
    expect((await savedTransaction(backend, books.description)).date).toContain(books.date);
  });

  test('opens the category that changed most', async ({ app, backend }) => {
    const labels = await categoryLabels(backend);
    const now = await reportedTransactions(backend, `${THIS_MONTH}-01`, TODAY);
    // The current month is compared with the same days of the month before.
    const then = await reportedTransactions(backend, `${LAST_MONTH}-01`, `${LAST_MONTH}-15`);
    const spent = (rows: typeof now, category: string | null) =>
      Math.max(0, -sum(rows.filter((row) => row.category === category)));
    const [largestChange] = [...new Set([...now, ...then].map((row) => row.category))]
      .filter((category) => category !== 'income')
      .map((category) => ({
        name: labels.get(category) ?? 'Uncategorized',
        change: money(spent(now, category) - spent(then, category)),
      }))
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

    await app.explore.open();
    await expect.poll(() => app.explore.overview()).toMatchObject({ largestChange });
    await app.explore.openLargestChange();
    await expect.poll(() => app.explore.category()).toMatchObject({ ...largestChange });
  });

  test("shows a category's last year, month by month", async ({ app, backend }) => {
    const year = Array.from({ length: 12 }, (_, index) => addMonths(LAST_MONTH, index - 11));
    const history = await Promise.all(
      year.map(async (month) => ({ month, amount: await spentOn(backend, 'groceries', month) })),
    );
    const [june, july] = history.slice(-3);

    await app.explore.open(LAST_MONTH);
    await app.explore.openCategory('Groceries');
    await app.explore.showHistory(12);
    await expect.poll(async () => (await app.explore.category())?.history).toEqual(history);

    await app.explore.openHistoryMonth(july!.month);
    await expect
      .poll(() => app.explore.category())
      .toMatchObject({ ...july, change: money(june!.amount - july!.amount) });

    await app.explore.openAllTransactions();
    await expect.poll(() => app.activity.month()).toBe(july!.month);
    await expect
      .poll(async () => {
        const rows = await app.activity.rows();
        return {
          amount: money(rows.reduce((total, row) => total + row.amount, 0)),
          categories: [...new Set(rows.map((row) => row.category))],
        };
      })
      .toEqual({ amount: july!.amount, categories: ['Groceries'] });
  });

  test('shows a month without spending as empty', async ({ app }) => {
    await app.explore.open('2026-12');
    await expect
      .poll(() => app.explore.overview())
      .toMatchObject({ month: '2026-12', spent: 0, categories: [], largestChange: null });
    expect(await app.explore.loadError()).toBeNull();
  });

  test('carries the month to monthly spending and cash flow', async ({ app }) => {
    await app.explore.open(LAST_MONTH);
    await app.explore.openComparison();
    await expect.poll(async () => (await app.comparison.selected())?.month).toBe(LAST_MONTH);
    await app.comparison.up();
    await expect.poll(async () => (await app.explore.overview())?.month).toBe(LAST_MONTH);
    await app.explore.openCashFlow();
    await expect.poll(async () => (await app.cashFlow.selected())?.month).toBe(LAST_MONTH);
  });

  test('recovers at every step when the data cannot load', async ({
    app,
    backend,
    network,
    ui,
  }) => {
    const transactions = /\/api\/transactions(\/summary)?$/;
    const amount = await spentOn(backend, 'groceries', LAST_MONTH);
    const market = { name: lastMonthMarket.description, amount: lastMonthMarket.amount };

    await network.failNextRequest('GET', transactions, 500);
    await app.explore.open(LAST_MONTH);
    await expect.poll(() => app.explore.loadError()).not.toBeNull();
    await app.explore.retryLoading();
    await expect
      .poll(() => app.explore.overview())
      .toMatchObject({ categories: expect.arrayContaining([{ name: 'Groceries', amount }]) });

    await network.failNextRequest('GET', transactions, 500);
    await app.explore.openCategory('Groceries');
    await expect.poll(() => app.explore.loadError()).not.toBeNull();
    await app.explore.retryLoading();
    await expect.poll(() => app.explore.category()).toMatchObject({ month: LAST_MONTH, amount });

    // React shows a merchant from the category's own transactions, without asking again.
    if (ui === 'react') {
      await app.explore.openMerchant(market.name);
      await expect
        .poll(() => app.explore.merchant())
        .toMatchObject({ month: LAST_MONTH, ...market });
      return;
    }
    await network.failNextRequest('GET', transactions, 500);
    await app.explore.openMerchant(market.name);
    await expect.poll(() => app.explore.loadError()).not.toBeNull();
    await app.explore.retryLoading();
    await expect.poll(() => app.explore.merchant()).toMatchObject({ month: LAST_MONTH, ...market });
  });
});

type Rows = Awaited<ReturnType<typeof reportedTransactions>>;

const money = (value: number) => Math.round(value * 100) / 100 + 0;
const sum = (rows: Rows) => money(rows.reduce((total, row) => total + row.chargedAmount, 0));
const charges = (rows: Rows) => rows.filter((row) => row.chargedAmount < 0);
const monthOf = (backend: Backend, month: string) =>
  reportedTransactions(backend, `${month}-01`, `${month}-31`);

async function spentOn(backend: Backend, category: string, month: string) {
  return sum((await monthOf(backend, month)).filter((row) => row.category === category));
}

async function categoryLabels(backend: Backend) {
  const { categories } = await backend.get<{ categories: { name: string; label: string }[] }>(
    '/categories',
  );
  return new Map<string | null, string>(categories.map(({ name, label }) => [name, label]));
}

function addMonths(month: string, count: number) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, number! - 1 + count, 1)).toISOString().slice(0, 7);
}

test('keeps the selected month when switching from monthly spending to cash flow through categories', async ({
  app,
}) => {
  await app.comparison.open(THIS_MONTH);
  await app.comparison.selectMonth(LAST_MONTH);
  await expect.poll(async () => (await app.comparison.selected())?.month).toBe(LAST_MONTH);
  await app.comparison.up();
  await app.explore.openCashFlow();
  await expect.poll(async () => (await app.cashFlow.selected())?.month).toBe(LAST_MONTH);
});

test('moves on from the month asked for while it still loads', async ({
  app,
  network,
  page,
  ui,
}) => {
  test.skip(ui === 'vue', 'The React pages wait for the figures before they change.');
  await app.explore.open('2026-09');
  await expect.poll(async () => (await app.explore.overview())?.month).toBe('2026-09');

  const slow = await network.holdResponse('GET', /\/api\/transactions\/summary$/);
  await page.keyboard.press('ArrowLeft');
  await slow.arrived;
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await app.explore.overview())?.month).toBe('2026-07');
  await slow.release();
  expect((await app.explore.overview())?.month).toBe('2026-07');
});
