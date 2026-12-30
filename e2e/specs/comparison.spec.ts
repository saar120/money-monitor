import type { Backend } from '../support/backend.ts';
import { reportedTransactions } from '../support/data.ts';
import { expect, LAST_MONTH, test, THIS_MONTH, TODAY } from '../support/test.ts';

const MONTH_BEFORE = '2026-07';

test.describe('comparing months', () => {
  test('compares a category between two months and opens what is behind it', async ({
    app,
    backend,
  }) => {
    const [july, august] = [
      await monthOf(backend, MONTH_BEFORE),
      await monthOf(backend, LAST_MONTH),
    ];
    const difference = money(august.groceries - july.groceries);
    expect(difference).not.toBe(0);

    await app.comparison.open();
    await expect
      .poll(() => app.comparison.selected())
      .toMatchObject({ month: THIS_MONTH, spent: (await monthOf(backend, THIS_MONTH)).spent });

    for (const [month, saved] of [
      [MONTH_BEFORE, july],
      [LAST_MONTH, august],
    ] as const) {
      await app.comparison.selectMonth(month);
      await expect
        .poll(() => app.comparison.selected())
        .toMatchObject({
          month,
          spent: saved.spent,
          categories: expect.arrayContaining([{ name: 'Groceries', amount: saved.groceries }]),
        });
    }

    await app.comparison.openCategory('Groceries');
    await expect
      .poll(() => app.explore.category())
      .toMatchObject({
        month: LAST_MONTH,
        name: 'Groceries',
        amount: august.groceries,
        change: 0 - difference,
      });
    await app.explore.openAllTransactions();
    await expect.poll(() => app.activity.month()).toBe(LAST_MONTH);
    await expect
      .poll(async () =>
        money((await app.activity.rows()).reduce((total, row) => total + row.amount, 0)),
      )
      .toBe(august.groceries);
  });

  test('looks back up to a year from the chosen month', async ({ app, backend }) => {
    const year = Array.from({ length: 12 }, (_, index) =>
      new Date(Date.UTC(2025, 8 + index, 1)).toISOString().slice(0, 7),
    );
    const saved = await Promise.all(
      year.map(async (month) => ({ month, spent: (await monthOf(backend, month)).spent })),
    );
    expect(saved.at(-1)!.month).toBe(LAST_MONTH);

    await app.comparison.open(LAST_MONTH);
    await app.comparison.showMonths(12);
    await expect.poll(() => app.comparison.months()).toEqual(saved);

    // Leaving the chosen month out of view returns to the latest one.
    await app.comparison.selectMonth('2026-04');
    await expect.poll(async () => (await app.comparison.selected())?.month).toBe('2026-04');
    await app.comparison.showMonths(3);
    await expect.poll(() => app.comparison.months()).toEqual(saved.slice(-3));
    await expect.poll(() => app.comparison.selected()).toMatchObject({ ...saved.at(-1) });
  });

  test('recovers when the months cannot load', async ({ app, backend, network }) => {
    await network.failNextRequest('GET', /\/api\/transactions\/summary$/, 500);
    await app.comparison.open(LAST_MONTH);
    await expect.poll(() => app.comparison.loadError()).not.toBeNull();

    await app.comparison.retryLoading();
    await expect
      .poll(() => app.comparison.selected())
      .toMatchObject({ month: LAST_MONTH, spent: (await monthOf(backend, LAST_MONTH)).spent });
    expect(await app.comparison.loadError()).toBeNull();
  });
});

const money = (value: number) => Math.round(value * 100) / 100 + 0;

/** What the ledger says about a month; the current one runs through today. */
async function monthOf(backend: Backend, month: string) {
  const end = month === THIS_MONTH ? TODAY : `${month}-31`;
  const rows = await reportedTransactions(backend, `${month}-01`, end);
  const sum = (amounts: number[]) => money(amounts.reduce((total, amount) => total + amount, 0));
  return {
    spent: sum(rows.filter((row) => row.chargedAmount < 0).map((row) => -row.chargedAmount)),
    groceries: sum(
      rows.filter((row) => row.category === 'groceries').map((row) => row.chargedAmount),
    ),
  };
}
