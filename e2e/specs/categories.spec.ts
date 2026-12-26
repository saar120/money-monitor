import type { App } from '../drivers/app.ts';
import type { Backend } from '../support/backend.ts';
import { editElsewhere, reportedTransactions, savedTransaction } from '../support/data.ts';
import { expect, known, test, THIS_MONTH, TODAY } from '../support/test.ts';

const { books, bulk, coffee, market } = known;
const hobbies = {
  name: 'Hobbies & crafts',
  identifier: 'hobbies',
  owner: 'Together',
  color: '#8968a8',
  rules: 'Yarn, paint and model kits',
} as const;

test.describe('managing categories', () => {
  test('a new category can be used right away', async ({ app, backend }) => {
    await app.categories.open();
    const before = await app.categories.rows();
    await app.categories.startNew();
    expect(await app.categories.canSave()).toBe(false);
    await app.categories.fill(hobbies);
    await app.categories.save();

    const added = { name: hobbies.name, rules: hobbies.rules, owner: hobbies.owner };
    await expect
      .poll(() => app.categories.rows())
      .toEqual([...before, { ...added, included: true }]);
    expect(await savedCategory(backend, hobbies.identifier)).toMatchObject({
      label: hobbies.name,
      color: hobbies.color,
      rules: hobbies.rules,
      defaultOwnerType: 'shared',
      ignoredFromStats: false,
    });

    await app.activity.open();
    await app.activity.setCategory(books.description, hobbies.name);
    await expect
      .poll(async () => (await savedTransaction(backend, books.description)).category)
      .toBe(hobbies.identifier);
    await expect.poll(() => shownCategory(app, books.description)).toBe(hobbies.name);
  });

  test('changes its name, colour, rules and owner', async ({ app, backend }) => {
    const changes = {
      name: 'Coffee out',
      owner: 'Member 2',
      color: '#123abc',
      rules: 'Espresso bars and bakeries',
    };
    await app.categories.open();
    await app.categories.select('Cafe & Bar');
    await app.categories.fill(changes);
    await app.categories.save();
    await expect
      .poll(() => savedCategory(backend, 'cafe-bar'))
      .toMatchObject({ label: changes.name, color: changes.color, rules: changes.rules });

    await app.shell.reload();
    await expect.poll(() => row(app, changes.name)).toMatchObject({ owner: changes.owner });
    await app.categories.select(changes.name);
    expect(await app.categories.form()).toEqual({
      ...changes,
      identifier: 'cafe-bar',
      included: true,
    });

    await app.activity.open();
    expect(await shownCategory(app, coffee.description)).toBe(changes.name);
    await app.activity.openTransaction(coffee.description);
    expect((await app.activity.details())?.owner).toBe(changes.owner);
  });

  test('deletes a category and keeps its transactions', async ({ app, backend }) => {
    const before = await spending(backend);
    await app.categories.open();
    await app.categories.remove('Cafe & Bar');

    await expect.poll(() => row(app, 'Cafe & Bar')).toBeUndefined();
    expect(await savedCategory(backend, 'cafe-bar')).toBeUndefined();
    expect(await savedTransaction(backend, coffee.description)).toMatchObject({
      category: 'cafe-bar',
      ignored: false,
    });
    await app.activity.open();
    expect((await app.activity.totals()).spending).toBeCloseTo(before, 1);
  });

  test('does not save a second category with the same identifier', async ({
    app,
    backend,
    guard,
  }) => {
    guard.expectFailure(/\/api\/categories$/, 409);
    const before = (await savedCategories(backend)).length;
    await app.categories.open();
    await app.categories.startNew();
    await app.categories.fill({ ...hobbies, identifier: 'groceries' });
    await app.categories.save();

    await expect.poll(() => app.categories.saveError()).not.toBeNull();
    expect(await app.categories.form()).toMatchObject({ ...hobbies, identifier: 'groceries' });
    expect(await savedCategories(backend)).toHaveLength(before);

    await app.categories.fill({ identifier: hobbies.identifier });
    await app.categories.save();
    await expect.poll(() => row(app, hobbies.name)).toBeDefined();
    expect(await savedCategories(backend)).toHaveLength(before + 1);
  });

  test('keeps the changes when saving fails', async ({ app, backend, network }) => {
    await app.categories.open();
    await app.categories.select('Groceries');
    await app.categories.fill({ name: 'Food at home', color: '#123abc' });
    await network.failNextRequest('PATCH', /\/api\/categories\/\d+$/, 500);
    await app.categories.save();

    await expect.poll(() => app.categories.saveError()).not.toBeNull();
    expect(await app.categories.form()).toMatchObject({ name: 'Food at home', color: '#123abc' });
    expect(await savedCategory(backend, 'groceries')).toMatchObject({ label: 'Groceries' });

    await app.categories.save();
    await expect.poll(() => row(app, 'Food at home')).toBeDefined();
    expect(await savedCategory(backend, 'groceries')).toMatchObject({ label: 'Food at home' });
  });

  test('does not save without a name or with an impossible colour', async ({ app }) => {
    await app.categories.open();
    await app.categories.select('Groceries');
    for (const [wrong, right] of [
      [{ name: '  ' }, { name: 'Groceries' }],
      [{ color: '#12' }, { color: '#123abc' }],
    ]) {
      await app.categories.fill(wrong!);
      expect(await app.categories.canSave(), JSON.stringify(wrong)).toBe(false);
      await app.categories.fill(right!);
      expect(await app.categories.canSave()).toBe(true);
    }
  });

  test('comes back after it could not load', async ({ app, network }) => {
    await network.failNextRequest('GET', /\/api\/categories$/, 500);
    await app.categories.open();
    expect(await app.categories.failedToLoad()).toBe(true);

    await app.categories.retryLoading();
    await expect.poll(() => row(app, 'Groceries')).toBeDefined();
    expect(await app.categories.failedToLoad()).toBe(false);
  });
});

test.describe('categories and reports', () => {
  test('leaves a category out of the totals and takes it back', async ({ app, backend }) => {
    // One purchase was left out by hand, which the category must not undo.
    await editElsewhere(backend, market.description, { ignored: true });
    const all = await spending(backend);
    const groceries = await spending(backend, 'groceries');
    expect(groceries).toBeGreaterThan(0);
    await app.activity.open();
    expect((await app.activity.totals()).spending).toBeCloseTo(all, 1);

    await include(app, 'Groceries', false);
    expect(await savedCategory(backend, 'groceries')).toMatchObject({ ignoredFromStats: true });
    await app.activity.open();
    expect((await app.activity.totals()).spending).toBeCloseTo(all - groceries, 1);

    await include(app, 'Groceries', true);
    await app.activity.open();
    expect((await app.activity.totals()).spending).toBeCloseTo(all, 1);
    expect(await savedTransaction(backend, market.description)).toMatchObject({ ignored: true });
  });

  test('categorizes a period again, except what was set by hand', async ({ app, backend }) => {
    const [bakery, , cinema] = bulk;
    await editElsewhere(backend, cinema.description, { category: 'gifts' });
    await app.categories.open();
    await app.categories.recategorize('2026-09-07', '2026-09-10');

    await expect.poll(() => app.categories.recategorized()).toBeGreaterThan(0);
    const category = async (description: string) =>
      (await savedTransaction(backend, description)).category;
    expect(await category(bakery.description)).toBe('cafe-bar');
    expect(await category(cinema.description)).toBe('gifts');
    expect(await category(coffee.description)).toBe(coffee.category);
  });
});

interface SavedCategory {
  name: string;
  label: string;
}

async function savedCategories(backend: Backend) {
  return (await backend.get<{ categories: SavedCategory[] }>('/categories')).categories;
}

async function savedCategory(backend: Backend, identifier: string) {
  return (await savedCategories(backend)).find((category) => category.name === identifier);
}

/** What was spent this month and counts in reports, in one category or in all. */
async function spending(backend: Backend, category?: string) {
  return (await reportedTransactions(backend, `${THIS_MONTH}-01`, TODAY))
    .filter((saved) => saved.chargedAmount < 0 && (!category || saved.category === category))
    .reduce((total, saved) => total - saved.chargedAmount, 0);
}

async function row(app: App, name: string) {
  return (await app.categories.rows()).find((category) => category.name === name);
}

async function shownCategory(app: App, description: string) {
  return (await app.activity.rows()).find((shown) => shown.description === description)?.category;
}

async function include(app: App, name: string, included: boolean) {
  await app.categories.open();
  await app.categories.select(name);
  await app.categories.fill({ included });
  await app.categories.save();
  await expect.poll(() => row(app, name)).toMatchObject({ included });
}

test('rejects an invalid category identifier before saving', async ({ app }, info) => {
  test.skip(info.project.name !== 'react');
  await app.categories.open();
  await app.categories.startNew();
  await app.categories.fill({ ...hobbies, identifier: 'bad/id' });
  expect(await app.categories.canSave()).toBe(false);
});

test('staying keeps a category draft and leaving discards it', async ({
  app,
  page,
  ui,
  network,
}) => {
  test.skip(ui === 'vue', 'React navigation guard');
  await app.categories.open();
  await app.categories.startNew();
  await app.categories.fill({ name: hobbies.name });
  const dialog = page.getByRole('alertdialog');
  await app.shell.goTo('home');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  const name = page.getByLabel('Display name', { exact: true });
  await expect(name).toHaveValue(hobbies.name);
  // Back works even while the next page is still loading.
  const slow = await network.holdResponse('GET', /\/api\/net-worth/);
  await app.shell.goTo('net-worth');
  await dialog.getByRole('button', { name: 'Discard' }).click();
  await slow.arrived;
  await page.goBack();
  await slow.release();
  await expect(page.getByRole('button', { name: 'New category', exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
});
