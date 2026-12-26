import { editElsewhere, savedTransaction } from '../support/data.ts';
import type { Backend } from '../support/backend.ts';
import { expect, known, LAST_MONTH, test } from '../support/test.ts';

const [workshop, kiosk, parking] = known.review;
/** The demo data adds one more. */
const waiting = known.review.length + 1;

test.describe('deciding', () => {
  test('confirms a transaction and moves to the next one', async ({ app, backend }) => {
    await app.review.open();
    const [first, second] = await app.review.queue();
    expect(await app.review.progress()).toEqual({ waiting, reviewed: 0, skipped: 0 });
    expect(await app.review.current()).toMatchObject({ ...first, ready: true });

    await app.review.confirm();
    await expect.poll(() => app.review.current()).toMatchObject({ ...second });
    expect(await app.review.progress()).toEqual({
      waiting: waiting - 1,
      reviewed: 1,
      skipped: 0,
    });
    expect(await descriptions(app)).not.toContain(first!.description);
    expect((await savedTransaction(backend, first!.description)).needsReview).toBe(false);
  });

  test('accepts a suggested category in one step', async ({ app, backend }) => {
    await app.review.open();
    await app.review.select(workshop.description);
    await expect
      .poll(() => app.review.current())
      .toMatchObject({
        description: workshop.description,
        amount: workshop.amount,
        category: 'Shopping',
        suggestions: ['House Expenses', 'Shopping'],
      });

    await app.review.acceptSuggestion('House Expenses');
    await expect.poll(() => descriptions(app)).not.toContain(workshop.description);
    expect(await savedTransaction(backend, workshop.description)).toMatchObject({
      category: 'house-expenses',
      needsReview: false,
    });
  });

  test('corrects everything before confirming', async ({ app, backend }) => {
    await app.review.open();
    await app.review.select(kiosk.description);
    await app.review.choose({
      category: 'Restaurants',
      owner: 'Together',
      effectiveDate: `${LAST_MONTH}-31`,
      included: false,
    });
    await app.review.confirm();

    await expect.poll(async () => (await app.review.progress()).reviewed).toBe(1);
    const saved = await savedTransaction(backend, kiosk.description);
    expect(saved).toMatchObject({
      category: 'restaurants',
      expenseOwnerType: 'shared',
      effectiveDate: `${LAST_MONTH}-31`,
      ignored: true,
      needsReview: false,
    });
    expect(saved.date).toContain(kiosk.date);
  });

  test('follows a category that is left out of reports', async ({ app, backend }) => {
    const { categories } = await backend.get<{ categories: { id: number; name: string }[] }>(
      '/categories',
    );
    const transfer = categories.find((category) => category.name === 'transfer')!;
    await backend.send('PATCH', `/categories/${transfer.id}`, { ignoredFromStats: true });

    await app.review.open();
    await app.review.select(kiosk.description);
    await app.review.choose({ category: 'Transfer' });
    await expect.poll(async () => (await app.review.current())?.included).toBe(false);
    await app.review.confirm();

    await expect.poll(async () => (await app.review.progress()).reviewed).toBe(1);
    expect((await savedTransaction(backend, kiosk.description)).ignored).toBe(true);
  });

  test('keeps an unfinished choice while looking at another transaction', async ({
    app,
    backend,
  }) => {
    await app.review.open();
    await app.review.select(kiosk.description);
    await app.review.choose({ category: 'Restaurants' });
    await app.review.select(parking.description);
    await expect.poll(async () => (await app.review.current())?.category).toBe('Parking');

    await app.review.select(kiosk.description);
    await expect.poll(async () => (await app.review.current())?.category).toBe('Restaurants');
    expect((await savedTransaction(backend, kiosk.description)).category).toBe('cafe-bar');
  });

  test('works through the whole queue', async ({ app, backend }) => {
    await app.review.open();
    for (let reviewed = 0; reviewed < waiting; reviewed++) {
      const [next] = await app.review.queue();
      await expect
        .poll(async () => (await app.review.current())?.description)
        .toBe(next!.description);
      if (!(await app.review.current())!.ready) {
        // One arrives without a category, which only the user can give.
        expect((await app.review.current())!.category).toBe('Uncategorized');
        await app.review.choose({ category: 'Groceries' });
      }
      await app.review.confirm();
      await expect.poll(async () => (await app.review.progress()).reviewed).toBe(reviewed + 1);
      await expect.poll(async () => (await app.review.queue()).length).toBe(waiting - reviewed - 1);
    }

    await expect.poll(() => app.review.allDone()).toBe(true);
    expect(await app.review.current()).toBeNull();
    expect(await waitingInBackend(backend)).toBe(0);
  });

  test('leaves transactions for later', async ({ app, backend }) => {
    await app.review.open();
    const queue = await app.review.queue();
    for (const { description } of queue) {
      await expect.poll(async () => (await app.review.current())?.description).toBe(description);
      await app.review.skip();
    }
    await expect.poll(() => app.review.queue()).toEqual([]);
    expect(await app.review.allDone()).toBe(false);
    expect(await app.review.progress()).toEqual({ waiting, reviewed: 0, skipped: waiting });
    expect(await waitingInBackend(backend)).toBe(waiting);

    await app.review.reviewSkipped();
    await expect.poll(() => app.review.queue()).toEqual(queue);
  });

  test('works with the keyboard', async ({ app }) => {
    await app.review.open();
    const [first, second] = await descriptions(app);
    const current = async () => (await app.review.current())?.description;

    await app.shell.press('ArrowDown');
    await expect.poll(current).toBe(second);
    await app.shell.press('ArrowUp');
    await expect.poll(current).toBe(first);
    await app.shell.press('Escape');
    await expect.poll(current).toBeUndefined();
    // Focus stays with the transaction, so it can be opened again.
    await app.shell.press('Enter');
    await expect.poll(current).toBe(first);
  });

  test('works across pages of fifty and keeps skipped items and drafts', async ({
    app,
    backend,
    ui,
  }) => {
    test.skip(ui === 'react', 'React loads more while scrolling.');
    const extra = 48;
    const { transactions } = await backend.get<{
      transactions: { id: number; date: string; resourceVersion: number }[];
    }>('/transactions?needsReview=false&limit=100');
    const toFlag = transactions.filter((tx) => tx.date < '2026-09-12').slice(0, extra);
    expect(toFlag).toHaveLength(extra);
    for (const tx of toFlag) {
      await backend.send('POST', `/transactions/${tx.id}/commands`, {
        commandId: crypto.randomUUID(),
        expectedVersion: tx.resourceVersion,
        patch: { category: 'shopping', confidence: 0.5 },
      });
    }
    const { transactions: pageTwoSaved } = await backend.get<{
      transactions: { id: number; description: string }[];
    }>('/transactions?needsReview=true&sortBy=date&sortOrder=desc&limit=10&offset=50');
    expect(pageTwoSaved).toHaveLength(waiting + extra - 50);
    const totalWaiting = waiting + extra;

    await app.review.open();
    await expect.poll(() => app.review.page()).toEqual({ current: 1, total: 2 });
    expect(await app.review.progress()).toEqual({ waiting: totalWaiting, reviewed: 0, skipped: 0 });
    expect(await app.review.queue()).toHaveLength(50);

    await app.review.select(kiosk.description);
    await app.review.choose({ category: 'Restaurants' });
    await app.review.select(parking.description);
    await app.review.skip();
    expect(await app.review.progress()).toEqual({ waiting: totalWaiting, reviewed: 0, skipped: 1 });

    await app.review.nextPage();
    await expect.poll(() => app.review.page()).toEqual({ current: 2, total: 2 });
    await expect.poll(async () => (await app.review.queue()).length).toBe(pageTwoSaved.length);

    await app.review.confirm();
    await expect.poll(async () => (await app.review.progress()).reviewed).toBe(1);
    await expect.poll(async () => (await app.review.queue()).length).toBe(pageTwoSaved.length - 1);
    const { transaction: firstDone } = await backend.get<{
      transaction: { needsReview: boolean };
    }>(`/transactions/${pageTwoSaved[0]!.id}`);
    expect(firstDone.needsReview).toBe(false);

    await app.review.previousPage();
    await expect.poll(() => app.review.page()).toEqual({ current: 1, total: 2 });
    expect(await descriptions(app)).not.toContain(parking.description);
    await app.review.select(kiosk.description);
    await expect.poll(async () => (await app.review.current())?.category).toBe('Restaurants');
    expect((await savedTransaction(backend, kiosk.description)).category).toBe('cafe-bar');

    await app.review.nextPage();
    await expect.poll(() => app.review.page()).toEqual({ current: 2, total: 2 });
    for (let i = 1; i < pageTwoSaved.length; i++) {
      await app.review.confirm();
      await expect.poll(async () => (await app.review.progress()).reviewed).toBe(i + 1);
    }

    // Emptying the last page returns to page 1 and hides pagination at 50 waiting.
    await expect.poll(() => app.review.page()).toBeNull();
    expect(await app.review.progress()).toEqual({
      waiting: 50,
      reviewed: pageTwoSaved.length,
      skipped: 1,
    });
    expect(await descriptions(app)).not.toContain(parking.description);
    await app.review.select(kiosk.description);
    await expect.poll(async () => (await app.review.current())?.category).toBe('Restaurants');
    expect(await waitingInBackend(backend)).toBe(50);
    const { transaction: lastDone } = await backend.get<{ transaction: { needsReview: boolean } }>(
      `/transactions/${pageTwoSaved.at(-1)!.id}`,
    );
    expect(lastDone.needsReview).toBe(false);
  });
});

test.describe('changing your mind', () => {
  test('takes back the last decision completely', async ({ app, backend }) => {
    const before = await savedTransaction(backend, workshop.description);
    await app.review.open();
    const queue = await app.review.queue();
    await app.review.select(workshop.description);
    await app.review.choose({ category: 'Restaurants', owner: 'Together', included: false });
    await app.review.confirm();
    await expect.poll(async () => (await app.review.progress()).reviewed).toBe(1);

    await app.review.undo();
    await expect.poll(() => app.review.queue()).toEqual(queue);
    expect(await app.review.progress()).toEqual({ waiting, reviewed: 0, skipped: 0 });
    expect(await app.review.current()).toMatchObject({
      description: workshop.description,
      category: 'Shopping',
      included: true,
    });
    expect(await savedTransaction(backend, workshop.description)).toEqual({
      ...before,
      resourceVersion: before.resourceVersion + 2,
    });
  });

  test('undoes once when the reply is lost', async ({ app, backend, network }) => {
    const before = await savedTransaction(backend, kiosk.description);
    await app.review.open();
    await app.review.select(kiosk.description);
    await app.review.confirm();
    await expect.poll(async () => (await app.review.progress()).reviewed).toBe(1);

    await network.loseNextResponse('PATCH', /\/api\/transactions\/\d+\/review\/undo$/);
    await app.review.undo();
    await expect.poll(() => app.review.failed()).toBe(true);
    await app.review.recover();

    await expect.poll(() => app.review.failed()).toBe(false);
    await expect.poll(() => descriptions(app)).toContain(kiosk.description);
    expect(await savedTransaction(backend, kiosk.description)).toEqual({
      ...before,
      resourceVersion: before.resourceVersion + 2,
    });
  });

  test('refuses to undo when the transaction changed on another device', async ({
    app,
    backend,
    guard,
  }) => {
    guard.expectFailure(/\/api\/transactions\/\d+\/review\/undo$/, 409);
    await app.review.open();
    await app.review.select(workshop.description);
    await app.review.choose({ category: 'Restaurants' });
    await app.review.confirm();
    await expect.poll(async () => (await app.review.progress()).reviewed).toBe(1);

    await editElsewhere(backend, workshop.description, {
      category: 'gifts',
      note: 'Updated on the phone',
    });
    const afterElsewhere = await savedTransaction(backend, workshop.description);

    await app.review.undo();
    await expect.poll(() => app.review.failed()).toBe(true);
    expect(await savedTransaction(backend, workshop.description)).toEqual(afterElsewhere);

    await app.review.recover();
    await expect.poll(() => app.review.failed()).toBe(false);
    expect(await descriptions(app)).not.toContain(workshop.description);
    expect(await app.review.progress()).toEqual({
      waiting: waiting - 1,
      reviewed: 1,
      skipped: 0,
    });
    expect(await savedTransaction(backend, workshop.description)).toEqual(afterElsewhere);
  });
});

test.describe('when something goes wrong', () => {
  test('saves once when the reply is lost', async ({ app, backend, network }) => {
    const { resourceVersion } = await savedTransaction(backend, kiosk.description);
    await app.review.open();
    await app.review.select(kiosk.description);
    await app.review.choose({ category: 'Restaurants' });
    await network.loseNextResponse('PATCH', /\/api\/transactions\/\d+\/review$/);
    await app.review.confirm();

    await expect.poll(() => app.review.failed()).toBe(true);
    expect(await descriptions(app)).toContain(kiosk.description);
    await app.review.recover();

    await expect.poll(() => descriptions(app)).not.toContain(kiosk.description);
    expect(await app.review.progress()).toEqual({
      waiting: waiting - 1,
      reviewed: 1,
      skipped: 0,
    });
    expect(await savedTransaction(backend, kiosk.description)).toMatchObject({
      category: 'restaurants',
      needsReview: false,
      resourceVersion: resourceVersion + 1,
    });
  });

  test('does not overwrite a decision made on another device', async ({ app, backend, guard }) => {
    guard.expectFailure(/\/api\/transactions\/\d+\/review$/, 409);
    await app.review.open();
    await app.review.select(kiosk.description);
    await app.review.choose({ category: 'Restaurants' });
    await editElsewhere(backend, kiosk.description, { category: 'gifts', reviewed: true });

    await app.review.confirm();
    await expect.poll(() => app.review.failed()).toBe(true);
    await app.review.recover();

    await expect.poll(() => descriptions(app)).not.toContain(kiosk.description);
    expect(await app.review.progress()).toEqual({
      waiting: waiting - 1,
      reviewed: 0,
      skipped: 0,
    });
    expect((await savedTransaction(backend, kiosk.description)).category).toBe('gifts');
  });

  test('can decide again after a note was added on another device', async ({
    app,
    backend,
    guard,
  }) => {
    guard.expectFailure(/\/api\/transactions\/\d+\/review$/, 409);
    await app.review.open();
    await app.review.select(kiosk.description);
    await editElsewhere(backend, kiosk.description, { note: 'Written on the phone' });
    await app.review.confirm();
    await expect.poll(() => app.review.failed()).toBe(true);
    expect((await savedTransaction(backend, kiosk.description)).needsReview).toBe(true);

    await app.review.recover();
    await expect.poll(() => app.review.failed()).toBe(false);
    await expect.poll(async () => (await app.review.current())?.ready).toBe(true);
    await app.review.select(kiosk.description);
    await app.review.choose({ category: 'Restaurants' });
    await app.review.confirm();

    await expect.poll(async () => (await app.review.progress()).reviewed).toBe(1);
    expect(await savedTransaction(backend, kiosk.description)).toMatchObject({
      category: 'restaurants',
      note: 'Written on the phone',
      needsReview: false,
    });
  });

  test('recovers when the queue cannot load', async ({ app, network }) => {
    await network.failNextRequest('GET', /\/api\/transactions$/, 500);
    await app.review.open();
    await expect.poll(() => app.review.failed()).toBe(true);
    // Not knowing what waits is not the same as being done.
    expect(await app.review.allDone()).toBe(false);

    await app.review.recover();
    await expect.poll(async () => (await app.review.queue()).length).toBe(waiting);
    expect(await app.review.failed()).toBe(false);
  });
});

type App = Parameters<Parameters<typeof test>[2]>[0]['app'];

async function descriptions(app: App) {
  return (await app.review.queue()).map((item) => item.description);
}

async function waitingInBackend(backend: Backend) {
  return (await backend.get<{ count: number }>('/transactions/needs-review/count')).count;
}
