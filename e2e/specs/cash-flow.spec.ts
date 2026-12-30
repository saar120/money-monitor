import type { Backend } from '../support/backend.ts';
import { editElsewhere, reportedTransactions } from '../support/data.ts';
import { expect, LAST_MONTH, test, THIS_MONTH, TODAY } from '../support/test.ts';

const MONTH_BEFORE = '2026-07';

test.describe('cash flow', () => {
  test('income, spending and what is left agree with the transactions', async ({
    app,
    backend,
  }) => {
    const now = await flowBetween(backend, `${THIS_MONTH}-01`, TODAY);
    // The current month is compared with the same days of the month before.
    const then = await flowBetween(backend, `${LAST_MONTH}-01`, `${LAST_MONTH}-15`);

    await app.cashFlow.open();
    await expect
      .poll(() => app.cashFlow.selected())
      .toEqual({ month: THIS_MONTH, ...now, change: money(now.left - then.left) });

    const [july, august] = [
      await monthFlow(backend, MONTH_BEFORE),
      await monthFlow(backend, LAST_MONTH),
    ];
    await app.cashFlow.open(LAST_MONTH);
    await expect
      .poll(() => app.cashFlow.selected())
      .toEqual({ month: LAST_MONTH, ...august, change: money(august.left - july.left) });
  });

  test('adds up a longer period', async ({ app, backend }) => {
    const year = Array.from({ length: 12 }, (_, index) =>
      new Date(Date.UTC(2025, 8 + index, 1)).toISOString().slice(0, 7),
    );
    const saved = await Promise.all(
      year.map(async (month) => ({ month, ...(await monthFlow(backend, month)) })),
    );
    const total = await flowBetween(backend, `${year[0]}-01`, `${LAST_MONTH}-31`);

    await app.cashFlow.open(LAST_MONTH);
    await app.cashFlow.showMonths(12);
    await expect
      .poll(() => app.cashFlow.months())
      .toEqual(saved.map(({ month, income, spent }) => ({ month, income, spent })));
    await expect
      .poll(() => app.cashFlow.period())
      .toEqual({ ...total, averageLeft: expect.closeTo(total.left / 12, 2) });

    await app.cashFlow.selectMonth(MONTH_BEFORE);
    await expect.poll(() => app.cashFlow.selected()).toMatchObject({ ...saved.at(-2) });
    await app.cashFlow.up();
    await expect
      .poll(() => app.explore.overview())
      .toMatchObject({ month: MONTH_BEFORE, spent: saved.at(-2)!.spent });
  });

  test('counts a salary in the month it was moved to', async ({ app, backend }) => {
    const [before, lastMonth] = [
      await flowBetween(backend, `${THIS_MONTH}-01`, TODAY),
      await monthFlow(backend, LAST_MONTH),
    ];
    const salary = (await reportedTransactions(backend, `${THIS_MONTH}-01`, TODAY)).find(
      (row) => row.category === 'income',
    )!;
    await editElsewhere(backend, salary.description, { effectiveDate: `${LAST_MONTH}-31` });

    await app.cashFlow.open();
    await expect
      .poll(() => app.cashFlow.selected())
      .toMatchObject({
        income: money(before.income - salary.chargedAmount),
        spent: before.spent,
        left: money(before.left - salary.chargedAmount),
      });
    await app.cashFlow.selectMonth(LAST_MONTH);
    await expect
      .poll(() => app.cashFlow.selected())
      .toMatchObject({
        month: LAST_MONTH,
        income: money(lastMonth.income + salary.chargedAmount),
        left: money(lastMonth.left + salary.chargedAmount),
      });
  });

  test('recovers when cash flow cannot load', async ({ app, backend, network }) => {
    // The totals and the diagram load separately; neither gets through.
    await network.failNextRequest('GET', /\/api\/transactions\/summary$/, 500);
    await network.failNextRequest('GET', /\/api\/transactions\/summary$/, 500);
    await app.cashFlow.open(LAST_MONTH);
    await expect.poll(() => app.cashFlow.loadError()).not.toBeNull();

    await app.cashFlow.retryLoading();
    await expect
      .poll(() => app.cashFlow.selected())
      .toMatchObject({ month: LAST_MONTH, ...(await monthFlow(backend, LAST_MONTH)) });
    await expect.poll(() => app.cashFlow.showsFlow()).toBe(true);
    expect(await app.cashFlow.loadError()).toBeNull();
  });

  test('keeps the totals when only the diagram cannot load', async ({ app, backend, network }) => {
    await network.failNextRequest('GET', /\/api\/categories$/, 500);
    await app.cashFlow.open(LAST_MONTH);
    await expect.poll(() => app.cashFlow.loadError()).not.toBeNull();
    await expect
      .poll(() => app.cashFlow.selected())
      .toMatchObject(await monthFlow(backend, LAST_MONTH));
    expect(await app.cashFlow.showsFlow()).toBe(false);

    await app.cashFlow.retryLoading();
    await expect.poll(() => app.cashFlow.showsFlow()).toBe(true);
    expect(await app.cashFlow.loadError()).toBeNull();
  });
});

const money = (value: number) => Math.round(value * 100) / 100 + 0;

/** What the ledger says came in, went out and is left between two dates. */
async function flowBetween(backend: Backend, startDate: string, endDate: string) {
  const amounts = (await reportedTransactions(backend, startDate, endDate)).map(
    (row) => row.chargedAmount,
  );
  const sum = (list: number[]) => money(list.reduce((total, amount) => total + amount, 0));
  const income = sum(amounts.filter((amount) => amount > 0));
  const spent = sum(amounts.filter((amount) => amount < 0).map((amount) => -amount));
  return { income, spent, left: money(income - spent) };
}

function monthFlow(backend: Backend, month: string) {
  return flowBetween(backend, `${month}-01`, `${month}-31`);
}
