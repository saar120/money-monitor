import type { App } from '../drivers/app.ts';
import type { Backend } from '../support/backend.ts';
import { editElsewhere, reportedTransactions, savedTransaction } from '../support/data.ts';
import { expect, known, LAST_MONTH, test, THIS_MONTH, TODAY } from '../support/test.ts';

const { coffee, books, refund, market } = known;
const OUTINGS = 'Coffee and shops';
const outings = {
  name: OUTINGS,
  amount: '900',
  period: 'monthly',
  categories: ['Cafe & Bar', 'Shopping'],
  alertAt: '75',
} as const;

test.describe('spending against a budget', () => {
  test('a new budget counts exactly the purchases of its categories', async ({ app, backend }) => {
    const spent = await spentOn(backend, ['cafe-bar', 'shopping'], `${THIS_MONTH}-01`, TODAY);
    await app.budgets.open();
    const before = await app.budgets.totals();

    await app.budgets.startNew();
    await app.budgets.fill({ ...outings, categories: [...outings.categories] });
    await app.budgets.save();

    await expect.poll(() => budget(app, OUTINGS)).toMatchObject({ limit: 900 });
    const created = (await budget(app, OUTINGS))!;
    expect(created.spent).toBeCloseTo(spent, 1);
    expect(created.left).toBeCloseTo(900 - spent, 1);
    expect(await app.budgets.totals()).toEqual({
      limit: before.limit + 900,
      spent: expect.closeTo(before.spent + spent, 1),
      left: expect.closeTo(before.left + 900 - spent, 1),
    });
    expect(await savedBudgets(backend)).toContainEqual(
      expect.objectContaining({
        name: OUTINGS,
        amount: 900,
        period: 'monthly',
        categoryNames: ['cafe-bar', 'shopping'],
        alertThreshold: 75,
        alertEnabled: true,
      }),
    );

    // The purchases behind it add up, and money coming back is not one of them.
    const purchases = await app.budgets.transactions(OUTINGS);
    expect(sum(purchases.map((purchase) => Math.abs(purchase.amount)))).toBeCloseTo(spent, 1);
    const descriptions = purchases.map((purchase) => purchase.description);
    expect(descriptions).toEqual(expect.arrayContaining([coffee.description, books.description]));
    expect(descriptions).not.toContain(refund.description);

    await app.budgets.openTransaction(books.description);
    await expect
      .poll(() => app.activity.details())
      .toMatchObject({ description: books.description, amount: books.amount });
  });

  test('warns when it is nearly used up and when it is exceeded', async ({ app, backend }) => {
    const spent = await spentOn(backend, ['shopping'], `${THIS_MONTH}-01`, TODAY);
    await addBudget(backend, 'Shops', ['shopping'], Math.ceil(spent * 2));
    await app.budgets.open();
    expect(await budget(app, 'Shops')).toMatchObject({ state: 'fine' });

    await changeAmount(app, 'Shops', Math.ceil(spent / 0.9));
    await expect.poll(() => budget(app, 'Shops')).toMatchObject({ state: 'near', percent: 90 });

    await changeAmount(app, 'Shops', Math.floor(spent / 2));
    await expect.poll(() => budget(app, 'Shops')).toMatchObject({ state: 'over', left: 0 });
    expect(await savedBudgets(backend)).toContainEqual(
      expect.objectContaining({ name: 'Shops', amount: Math.floor(spent / 2) }),
    );

    await app.shell.reload();
    await expect.poll(() => budget(app, 'Shops')).toMatchObject({ state: 'over' });
  });

  test('a purchase counts in the month it was moved to', async ({ app, backend }) => {
    await editElsewhere(backend, market.description, { effectiveDate: `${LAST_MONTH}-31` });
    const thisMonth = await spentOn(backend, ['groceries'], `${THIS_MONTH}-01`, TODAY);
    const lastMonth = await spentOn(backend, ['groceries'], `${LAST_MONTH}-01`, `${LAST_MONTH}-31`);

    await app.budgets.open();
    await expect
      .poll(async () => (await budget(app, 'Groceries'))?.spent)
      .toBeCloseTo(thisMonth, 1);
    expect(await describe(app, 'Groceries')).not.toContain(market.description);

    await app.budgets.previousMonth();
    await expect
      .poll(async () => (await budget(app, 'Groceries'))?.spent)
      .toBeCloseTo(lastMonth, 1);
    expect(await app.budgets.transactions('Groceries')).toContainEqual({
      description: market.description,
      amount: Math.abs(market.amount),
      date: `${LAST_MONTH}-31`,
    });
  });

  test('a yearly budget counts from January to the chosen month', async ({ app, backend }) => {
    await app.budgets.open({ month: LAST_MONTH });
    await app.budgets.show('yearly');
    const spent = await spentOn(backend, ['insurance'], '2026-01-01', `${LAST_MONTH}-31`);
    await expect
      .poll(() => app.budgets.rows())
      .toEqual([
        expect.objectContaining({
          name: 'Insurance',
          limit: 6_000,
          spent: expect.closeTo(spent, 1),
        }),
      ]);
  });
});

test.describe('managing budgets', () => {
  test('deletes a budget and keeps its purchases', async ({ app, backend }) => {
    await app.budgets.open();
    await app.budgets.remove('Groceries');

    await expect.poll(() => budget(app, 'Groceries')).toBeUndefined();
    expect((await savedBudgets(backend)).map((saved) => saved.name)).not.toContain('Groceries');
    expect(await savedTransaction(backend, market.description)).toMatchObject({
      category: 'groceries',
      ignored: false,
    });
  });

  test('creates a first budget from the empty state', async ({ app, backend }) => {
    for (const saved of await savedBudgets(backend)) {
      await backend.send('DELETE', `/budgets/${saved.id}`);
    }
    const spent = await spentOn(backend, ['cafe-bar', 'shopping'], `${THIS_MONTH}-01`, TODAY);

    await app.budgets.open();
    expect(await app.budgets.isEmpty()).toBe(true);
    expect(await app.budgets.rows()).toEqual([]);

    await app.budgets.startFirst();
    await app.budgets.fill({ ...outings, categories: [...outings.categories] });
    await app.budgets.save();

    await expect.poll(() => app.budgets.isEmpty()).toBe(false);
    await expect
      .poll(() => budget(app, OUTINGS))
      .toMatchObject({ limit: 900, spent: expect.closeTo(spent, 1) });
    expect(await savedBudgets(backend)).toEqual([
      expect.objectContaining({ name: OUTINGS, amount: 900 }),
    ]);
  });

  test('keeps the budget and says so when deleting fails', async ({ app, backend, network }) => {
    await app.budgets.open();
    await network.failNextRequest('DELETE', /\/api\/budgets\/\d+$/, 500);
    await app.budgets.remove('Groceries');

    await expect.poll(() => app.budgets.deleteError()).not.toBeNull();
    expect(await budget(app, 'Groceries')).toBeDefined();
    expect((await savedBudgets(backend)).map((saved) => saved.name)).toContain('Groceries');

    await app.budgets.confirmDelete();
    await expect.poll(() => app.budgets.deleteError()).toBeNull();
    await expect.poll(() => budget(app, 'Groceries')).toBeUndefined();
    expect((await savedBudgets(backend)).map((saved) => saved.name)).not.toContain('Groceries');
  });

  test('keeps what was typed when saving fails', async ({ app, backend, network }) => {
    await app.budgets.open();
    await app.budgets.startNew();
    await app.budgets.fill({ ...outings, categories: [...outings.categories] });
    await network.failNextRequest('POST', /\/api\/budgets$/, 500);
    await app.budgets.save();

    await expect.poll(() => app.budgets.saveError()).not.toBeNull();
    expect(await app.budgets.form()).toEqual(outings);
    await app.budgets.save();
    await expect.poll(() => app.budgets.form()).toBeNull();
    expect((await savedBudgets(backend)).filter((saved) => saved.name === OUTINGS)).toHaveLength(1);
  });

  test('does not save an incomplete or impossible budget', async ({ app, backend }) => {
    const before = await savedBudgets(backend);
    await app.budgets.open();
    await app.budgets.startNew();
    expect(await app.budgets.canSave()).toBe(false);

    await app.budgets.fill({ ...outings, categories: [...outings.categories] });
    expect(await app.budgets.canSave()).toBe(true);
    for (const [wrong, right] of [
      [{ name: '  ' }, { name: OUTINGS }],
      [{ name: 'x'.repeat(101) }, { name: OUTINGS }],
      [{ amount: '0' }, { amount: '900' }],
      [{ amount: '-50' }, { amount: '900' }],
      [{ alertAt: '101' }, { alertAt: '75' }],
      [{ categories: [] }, { categories: ['Shopping'] }],
    ]) {
      await app.budgets.fill(wrong!);
      expect(await app.budgets.canSave(), JSON.stringify(wrong)).toBe(false);
      await app.budgets.fill(right!);
      expect(await app.budgets.canSave()).toBe(true);
    }

    await app.budgets.cancel();
    await expect.poll(() => app.budgets.form()).toBeNull();
    expect(await savedBudgets(backend)).toEqual(before);
  });

  test('comes back after it could not load', async ({ app, network }) => {
    await network.failNextRequest('GET', /\/api\/budgets\/progress$/, 500);
    await app.budgets.open();
    expect(await app.budgets.failedToLoad()).toBe(true);

    await app.budgets.retryLoading();
    await expect
      .poll(async () => (await app.budgets.rows()).map((row) => row.name))
      .toEqual(['Groceries', 'Dining out']);
    expect(await app.budgets.failedToLoad()).toBe(false);
  });
});

interface SavedBudget {
  id: number;
  name: string;
  amount: number;
}

async function savedBudgets(backend: Backend) {
  return (await backend.get<{ budgets: SavedBudget[] }>('/budgets')).budgets;
}

/** Adds a monthly budget that warns at 80 percent. */
async function addBudget(backend: Backend, name: string, categoryNames: string[], amount: number) {
  await backend.send('POST', '/budgets', { name, amount, categoryNames });
}

/** What the saved purchases in these categories add up to, by reporting date. */
async function spentOn(backend: Backend, categories: string[], from: string, to: string) {
  const purchases = (await reportedTransactions(backend, from, to)).filter(
    (row) => row.chargedAmount < 0 && categories.includes(row.category ?? ''),
  );
  return -sum(purchases.map((row) => row.chargedAmount));
}

async function budget(app: App, name: string) {
  return (await app.budgets.rows()).find((row) => row.name === name);
}

async function describe(app: App, name: string) {
  return (await app.budgets.transactions(name)).map((purchase) => purchase.description);
}

async function changeAmount(app: App, name: string, amount: number) {
  await app.budgets.startEditing(name);
  await app.budgets.fill({ amount: String(amount) });
  await app.budgets.save();
}

function sum(amounts: number[]) {
  return amounts.reduce((total, amount) => total + amount, 0);
}

test('palette opens creation forms and Back skips closed forms', async ({ app, page, ui }) => {
  test.skip(ui === 'vue', 'React command palette');
  await app.shell.visit('/');
  for (const [action, path] of [
    ['New budget', '/budgets'],
    ['Add account', '/accounts'],
  ] as const) {
    await page.keyboard.press('ControlOrMeta+k');
    const input = page.getByRole('dialog').getByRole('combobox');
    await input.fill(action);
    await input.press('Enter');
    const form = page.getByRole('dialog', { name: action, exact: true });
    await expect(form).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
    await page.goBack();
    await expect.poll(() => app.shell.location().pathname).toBe('/');
    await expect(form).toBeHidden();
  }
});
