import type { Backend } from '../support/backend.ts';
import { connectAccount, savedTransaction, savedTransactions } from '../support/data.ts';
import { bank, expect, test } from '../support/test.ts';

const CHECKING = 'Harbor Checking';
const ONE = 'Harbor One';
const [flight] = bank.newTransactions;

test.describe('syncing everything', () => {
  test.beforeEach(async ({ backend }) => switchOffDemoAccounts(backend));

  test('refreshes Home while the second account still needs a code', async ({
    app,
    backend,
    ui,
  }) => {
    test.skip(ui === 'vue', 'React refreshes after each account');
    await connectAccount(backend, 'leumi', CHECKING);
    await connectAccount(backend, 'oneZero', ONE);
    await app.home.open();
    const before = (await app.home.figures()).spending;
    if (before === null) throw new Error('Missing spending');
    await backend.send('POST', '/scrape/all');
    await expect.poll(() => app.sync.codeRequest()).toBe(ONE);
    const purchases = bank.newTransactions.reduce((sum, { amount }) => sum - amount, 0);
    await expect
      .poll(async () => (await app.home.figures()).spending)
      .toBeCloseTo(before + purchases, 2);
    expect(await app.sync.codeRequest()).toBe(ONE);
    await app.sync.enterCode(bank.otp);
    await expect.poll(() => app.sync.state()).toBe('completed');
  });

  test('follows every account to the end and keeps the result', async ({ app, backend }) => {
    await connectAccount(backend, 'leumi', CHECKING);
    await connectAccount(backend, 'oneZero', ONE);
    await app.sync.open();
    expect(await app.sync.accounts()).toEqual([
      { name: CHECKING, synced: false },
      { name: ONE, synced: false },
    ]);

    await app.sync.syncAll();
    await expect.poll(() => app.sync.codeRequest()).toBe(ONE);
    expect(await app.sync.state()).toBe('running');
    await expect
      .poll(() => app.sync.progress())
      .toEqual({ [CHECKING]: 'done', [ONE]: 'needs code' });

    await app.sync.enterCode(bank.otp);
    await expect.poll(() => app.sync.state()).toBe('completed');
    const { found, added } = await app.sync.result();
    await expect
      .poll(async () => (await app.sync.history())[0])
      .toEqual({
        startedBy: 'Manual',
        state: 'completed',
        accounts: [CHECKING, ONE],
        succeeded: 2,
        failed: 0,
        found,
        added,
      });
    expect(found).toBe(2 * bank.newTransactions.length);
    expect(await app.sync.accounts()).toEqual([
      { name: CHECKING, synced: true },
      { name: ONE, synced: true },
    ]);
  });

  test('saves what worked and says why the rest failed', async ({ app, backend }) => {
    await connectAccount(backend, 'leumi', CHECKING);
    await connectAccount(backend, 'leumi', 'Harbor Old', 'wrong');
    await app.sync.open();
    await app.sync.syncAll();
    await expect.poll(() => app.sync.state()).toBe('failed');

    await expect
      .poll(async () => (await app.sync.history())[0])
      .toMatchObject({ state: 'failed', succeeded: 1, failed: 1, added: 2 });
    expect(await app.sync.newestDetails()).toEqual([
      { account: CHECKING, error: null },
      { account: 'Harbor Old', error: 'The bank rejected these sign-in details' },
    ]);
    expect(await savedTransactions(backend, flight.description)).toHaveLength(1);
  });

  test('leaves out accounts that are only synced by hand', async ({ app, backend }) => {
    await connectAccount(backend, 'leumi', CHECKING);
    await connectAccount(backend, 'leumi', 'Harbor Savings');
    await app.accounts.open();
    await app.accounts.openAccount('Harbor Savings');
    await app.accounts.edit({ manualSyncOnly: true, alertAfterDays: 14 });
    await expect
      .poll(async () => {
        const { accounts } = await backend.get<{ accounts: Record<string, unknown>[] }>(
          '/accounts',
        );
        return accounts.at(-1);
      })
      .toMatchObject({ manualScrapeOnly: true, stalenessDays: 14 });

    await app.sync.open();
    await app.sync.syncAll();
    await expect.poll(() => app.sync.state()).toBe('completed');
    await expect.poll(async () => (await app.sync.history())[0]?.accounts).toEqual([CHECKING]);

    await app.sync.syncAccount('Harbor Savings');
    await expect
      .poll(async () => (await app.sync.history())[0])
      .toMatchObject({
        startedBy: 'Single account',
        state: 'completed',
        accounts: ['Harbor Savings'],
      });
  });
});

test.describe('a running sync', () => {
  test('stays in view and can be stopped from another page', async ({ app, backend }) => {
    await connectAccount(backend, 'leumi', CHECKING, 'slow');
    await app.sync.open();
    await app.sync.syncAccount(CHECKING);
    await expect.poll(() => app.sync.state()).toBe('running');

    await app.shell.goTo('budgets');
    await expect.poll(() => app.shell.currentDestination()).toBe('budgets');
    expect(await app.sync.state()).toBe('running');
    await app.sync.cancel();
    await expect.poll(() => app.sync.state()).toBe('cancelled');
    await app.sync.dismissResult();
    await expect.poll(() => app.sync.state()).toBeNull();

    await app.sync.open();
    expect((await app.sync.history())[0]).toMatchObject({ state: 'cancelled', added: 0 });
    // Nothing is left running, so the next sync can start.
    await connectAccount(backend, 'leumi', 'Harbor Savings');
    await app.sync.open();
    await app.sync.syncAccount('Harbor Savings');
    await expect.poll(() => app.sync.state()).toBe('completed');
  });

  test('survives a reload, and asks for the code again', async ({ app, backend }) => {
    await connectAccount(backend, 'oneZero', ONE);
    await app.sync.open();
    await app.sync.syncAccount(ONE);
    await expect.poll(() => app.sync.codeRequest()).toBe(ONE);

    await app.shell.reload();
    await expect.poll(() => app.sync.codeRequest()).toBe(ONE);
    expect(await app.sync.state()).toBe('running');
    await app.sync.enterCode(bank.otp);
    await expect.poll(() => app.sync.state()).toBe('completed');
    expect(await savedTransactions(backend, flight.description)).toHaveLength(1);
  });

  test('started elsewhere shows up here', async ({ app, backend }) => {
    const id = await connectAccount(backend, 'leumi', CHECKING, 'slow');
    await app.sync.open();
    await backend.send('POST', `/scrape/${id}`);
    await expect.poll(() => app.sync.progress()).toEqual({ [CHECKING]: 'syncing' });
    await app.sync.cancel();
    await expect.poll(() => app.sync.state()).toBe('cancelled');
  });
});

test('a sync that cannot start says so and can be tried again', async ({
  app,
  backend,
  network,
}) => {
  await connectAccount(backend, 'leumi', CHECKING);
  await app.sync.open();
  await network.failNextRequest('POST', /\/api\/scrape\/\d+$/, 500);
  await app.sync.syncAccount(CHECKING);
  await expect.poll(() => app.sync.error()).not.toBeNull();
  expect(await app.sync.state()).toBeNull();

  await app.sync.syncAccount(CHECKING);
  await expect.poll(() => app.sync.state()).toBe('completed');
  expect(await app.sync.error()).toBeNull();
});

test('refuses a second sync while one is already running', async ({
  app,
  backend,
  guard,
  network,
}) => {
  await switchOffDemoAccounts(backend);
  const checkingId = await connectAccount(backend, 'leumi', CHECKING, 'slow');
  await connectAccount(backend, 'leumi', 'Harbor Savings');

  await backend.send('POST', `/scrape/${checkingId}`);
  const state = await network.holdResponse('GET', /\/api\/scrape\/sessions/);
  await app.accounts.open();
  await app.accounts.openAccount('Harbor Savings');

  guard.expectFailure(/\/api\/scrape\/\d+$/, 429);
  await app.accounts.sync();
  await expect.poll(() => app.accounts.error()).toContain('A scrape is already in progress');

  const { activeSessions, sessions } = await backend.get<{
    activeSessions: { id: number; accountIds: string }[];
    sessions: { id: number }[];
  }>('/scrape/sessions');
  expect(activeSessions).toHaveLength(1);
  expect(sessions).toHaveLength(1);
  expect(JSON.parse(activeSessions[0]!.accountIds)).toEqual([checkingId]);

  await state.release();
  await expect.poll(() => app.sync.state()).toBe('running');
  await app.sync.open();
  expect(await app.sync.canSync()).toBe(false);
  await app.sync.cancel();
  await expect.poll(() => app.sync.state()).toBe('cancelled');
});

test('refuses to sync in demo mode', async ({ app, backend, guard }) => {
  await backend.send('POST', '/demo/toggle', { enabled: true });
  guard.expectFailure(/\/api\/scrape\/(all|\d+)$/, 400);

  await app.sync.open();
  const [firstAccount] = await app.sync.accounts();
  await app.sync.syncAll();
  await expect.poll(() => app.sync.error()).toContain('demo mode');
  expect(await app.sync.state()).toBeNull();

  await app.sync.syncAccount(firstAccount!.name);
  await expect.poll(() => app.sync.error()).toContain('demo mode');
  expect(await app.sync.state()).toBeNull();

  const { sessions, activeSessions } = await backend.get<{
    sessions: unknown[];
    activeSessions: unknown[];
  }>('/scrape/sessions');
  expect(sessions).toEqual([]);
  expect(activeSessions).toEqual([]);
});

test('saves transactions and says when categorizing them failed', async ({ app, backend }) => {
  await switchOffDemoAccounts(backend);
  await connectAccount(backend, 'leumi', CHECKING);
  await backend.failCategorization();

  await app.sync.open();
  await app.sync.syncAccount(CHECKING);
  await expect.poll(() => app.sync.state()).toBe('failed');
  expect(await app.sync.result()).toMatchObject({
    found: bank.newTransactions.length,
    added: bank.newTransactions.length,
    categorized: 0,
    categorizationError: expect.stringMatching(/Categorization failed.*Categorizer unavailable/),
  });
  expect(await app.sync.error()).toBeNull();

  await expect
    .poll(async () => (await app.sync.history())[0])
    .toMatchObject({
      state: 'failed',
      succeeded: 1,
      failed: 0,
      found: bank.newTransactions.length,
      added: bank.newTransactions.length,
    });
  expect(await app.sync.newestDetails()).toEqual([{ account: CHECKING, error: null }]);
  for (const tx of bank.newTransactions) {
    expect(await savedTransaction(backend, tx.description)).toMatchObject({
      chargedAmount: tx.amount,
      category: null,
    });
  }
});

/** The demo accounts have no sign-in details, so only accounts from the test are left. */
async function switchOffDemoAccounts(backend: Backend) {
  for (const id of [1, 2, 3, 4]) await backend.send('PUT', `/accounts/${id}`, { isActive: false });
}
