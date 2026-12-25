import { utils, write } from 'xlsx';
import { connectAccount, savedTransaction, savedTransactions } from '../support/data.ts';
import { bank, expect, known, test } from '../support/test.ts';

test.describe('connecting a bank', () => {
  test('brings its balance and transactions in for the right person', async ({ app }) => {
    const name = 'Harbor Checking';
    await app.accounts.open();
    await app.accounts.add({
      bank: 'Bank Leumi',
      name,
      owner: 'Member 2',
      signIn: { username: 'e2e', password: 'right' },
    });
    // The new account opens, ready for its first sync.
    await expect
      .poll(() => app.accounts.details())
      .toMatchObject({ name, owner: 'Member 2', active: true });
    expect(await app.accounts.accounts()).toContainEqual({
      name,
      owner: 'Member 2',
      synced: false,
      balance: null,
    });

    await app.accounts.sync();
    await expect.poll(() => app.sync.state()).toBe('completed');
    await expect
      .poll(() => app.accounts.accounts())
      .toContainEqual({ name, owner: 'Member 2', synced: true, balance: bank.balance });

    await app.activity.open();
    await app.activity.filter({ account: name });
    await expect.poll(() => app.activity.count()).toBe(bank.newTransactions.length);
    const rows = await app.activity.rows();
    expect(rows.map(({ description, amount }) => ({ description, amount }))).toEqual(
      expect.arrayContaining([...bank.newTransactions]),
    );
    await app.activity.openTransaction(bank.newTransactions[0].description);
    expect((await app.activity.details())?.owner).toBe('Member 2');
  });

  test('explains a wrong password and works once it is corrected', async ({ app, backend }) => {
    const name = 'Harbor Checking';
    await app.accounts.open();
    await app.accounts.add({
      bank: 'Bank Leumi',
      name,
      owner: 'Member 1',
      signIn: { username: 'e2e', password: 'wrong' },
    });
    await expect.poll(async () => (await app.accounts.details())?.name).toBe(name);
    await app.accounts.sync();
    await expect.poll(() => app.sync.state()).toBe('failed');
    await app.sync.open();
    expect(await app.sync.newestDetails()).toEqual([
      { account: name, error: expect.stringContaining('rejected these sign-in details') },
    ]);

    await app.accounts.open();
    await app.accounts.openAccount(name);
    await app.accounts.updateSignIn({ username: 'e2e', password: 'right' });
    await app.accounts.sync();
    await expect.poll(() => app.sync.state()).toBe('completed');
    expect(await savedTransactions(backend, bank.newTransactions[0].description)).toHaveLength(1);
  });

  test('asks again for a one-time code after a wrong one', async ({ app }) => {
    const name = 'Harbor One';
    await app.accounts.open();
    await app.accounts.add({
      bank: 'One Zero',
      name,
      owner: 'Member 1',
      signIn: { email: 'e2e@example.com', password: 'right', phone: '+972500000000' },
    });
    await expect.poll(async () => (await app.accounts.details())?.name).toBe(name);

    await app.accounts.sync();
    await expect.poll(() => app.sync.codeRequest()).toBe(name);
    await app.sync.enterCode('000000');
    await expect.poll(() => app.sync.state()).toBe('failed');
    expect(await app.sync.codeRequest()).toBeNull();

    await app.accounts.sync();
    await expect.poll(() => app.sync.codeRequest()).toBe(name);
    await app.sync.enterCode(bank.otp);
    await expect.poll(() => app.sync.state()).toBe('completed');
    await expect
      .poll(async () => (await app.accounts.accounts()).find((row) => row.name === name)?.balance)
      .toBe(bank.balance);
  });

  test('waits while someone signs in by hand', async ({ app, backend }) => {
    const name = 'Harbor Card';
    await app.accounts.open();
    await app.accounts.add({
      bank: 'Isracard',
      name,
      owner: 'Member 1',
      signIn: { idNumber: '000000018', cardDigits: '123456', password: 'right' },
    });
    await expect.poll(async () => (await app.accounts.details())?.name).toBe(name);

    await app.accounts.sync();
    await expect.poll(() => app.sync.signInRequest()).toBe(name);
    expect(await savedTransactions(backend, bank.newTransactions[0].description)).toEqual([]);
    await app.sync.confirmSignIn();
    await expect.poll(() => app.sync.state()).toBe('completed');
    expect(await savedTransactions(backend, bank.newTransactions[0].description)).toHaveLength(1);
  });
});

test.describe('an account', () => {
  const CARD = 'Isracard Platinum';

  test('can be renamed and given to someone else, with its transactions', async ({
    app,
    network,
  }) => {
    await app.accounts.open();
    await app.accounts.openAccount(CARD);
    await network.dropNextRequest('PUT', /\/api\/accounts\/\d+$/);
    await app.accounts.edit({ name: 'Family Card', owner: 'Member 2' });
    await expect.poll(() => app.accounts.error()).not.toBeNull();
    // The failure keeps what was typed, so saving again is enough.
    expect(await app.accounts.details()).toMatchObject({ name: 'Family Card', owner: 'Member 2' });

    const renamed = async () =>
      (await app.accounts.accounts()).find((row) => row.name === 'Family Card');
    await app.accounts.retrySave();
    await expect.poll(renamed).toMatchObject({ owner: 'Member 2' });
    expect(await app.accounts.error()).toBeNull();
    await app.shell.reload();
    await expect.poll(renamed).toMatchObject({ owner: 'Member 2' });

    await app.activity.open();
    await app.activity.openTransaction(known.coffee.description);
    expect((await app.activity.details())?.owner).toBe('Member 2');
  });

  test('that is switched off leaves the totals and syncs, but keeps its history', async ({
    app,
    backend,
  }) => {
    const savings = 'Bank Leumi - Savings';
    const history = '/transactions?accountId=2&limit=1';
    const { pagination } = await backend.get<{ pagination: { total: number } }>(history);
    await app.netWorth.open();
    const before = await app.netWorth.summary();
    const balance = (await app.netWorth.bankBalances()).find(
      (row) => row.name === savings,
    )!.balance;

    await app.accounts.open();
    await app.accounts.openAccount(savings);
    await app.accounts.edit({ active: false });
    await expect
      .poll(async () => {
        const { accounts } = await backend.get<{ accounts: { id: number; isActive: boolean }[] }>(
          '/accounts',
        );
        return accounts.find((account) => account.id === 2)?.isActive;
      })
      .toBe(false);

    await app.netWorth.open();
    expect((await app.netWorth.summary()).total).toBeCloseTo(before.total - balance, 1);
    await app.sync.open();
    expect((await app.sync.accounts()).map((row) => row.name)).not.toContain(savings);
    expect(await backend.get(history)).toMatchObject({ pagination: { total: pagination.total } });
  });

  test('that is deleted takes only its own transactions with it', async ({ app, backend }) => {
    const total = async (query = '') =>
      (await backend.get<{ pagination: { total: number } }>(`/transactions?limit=1${query}`))
        .pagination.total;
    const [all, onCard] = [await total(), await total('&accountId=4')];
    expect(onCard).toBeGreaterThan(0);

    await app.accounts.open();
    await app.accounts.openAccount('Max Visa');
    await app.accounts.delete();
    await expect
      .poll(async () => (await app.accounts.accounts()).map((row) => row.name))
      .not.toContain('Max Visa');
    expect(await total()).toBe(all - onCard);
  });
});

test.describe('a One Zero statement', () => {
  const name = 'Harbor One';
  const [flight, flowers] = bank.newTransactions;

  test.beforeEach(async ({ backend }) => {
    await connectAccount(backend, 'oneZero', name);
  });

  test('is checked first, imported once, and recognized by the next sync', async ({
    app,
    backend,
  }) => {
    const file = statement([
      ['2026-09-14', flight.description, flight.amount],
      ['2026-09-03', 'Harbor Ferry', -36],
    ]);
    await app.accounts.open();
    await app.accounts.openAccount(name);
    await app.accounts.chooseStatement(file);
    await expect
      .poll(() => app.accounts.statement())
      .toEqual({
        added: 2,
        linked: 0,
        alreadyImported: 0,
        needsReview: 0,
        problems: [],
        canImport: true,
      });
    expect(await savedTransactions(backend, 'Harbor Ferry')).toEqual([]);

    await app.accounts.importStatement();
    await expect
      .poll(() => savedTransactions(backend, 'Harbor Ferry'))
      .toMatchObject([{ chargedAmount: -36, date: expect.stringContaining('2026-09-03') }]);

    await app.accounts.open();
    await app.accounts.openAccount(name);
    await app.accounts.chooseStatement(file);
    await expect
      .poll(() => app.accounts.statement())
      .toMatchObject({ added: 0, alreadyImported: 2, canImport: false });

    await app.sync.open();
    await app.sync.syncAccount(name);
    await expect.poll(() => app.sync.codeRequest()).toBe(name);
    await app.sync.enterCode(bank.otp);
    await expect.poll(() => app.sync.state()).toBe('completed');
    expect(await savedTransactions(backend, flight.description)).toHaveLength(1);
    expect(await savedTransactions(backend, flowers.description)).toHaveLength(1);
  });

  test('is not imported while any row is unclear', async ({ app, backend }) => {
    await app.accounts.open();
    await app.accounts.openAccount(name);
    await app.accounts.chooseStatement(
      statement([
        ['2026-09-03', 'Harbor Ferry', -36],
        ['2026-09-04', 'Lagoon Hotel', -300, 'USD'],
      ]),
    );
    await expect
      .poll(() => app.accounts.statement())
      .toMatchObject({ added: 1, problems: [expect.stringContaining('ILS')], canImport: false });
    expect(await savedTransactions(backend, 'Harbor Ferry')).toEqual([]);
  });

  test('adds nothing twice when confirming again after a lost reply', async ({
    app,
    backend,
    network,
  }) => {
    await app.accounts.open();
    await app.accounts.openAccount(name);
    await app.accounts.chooseStatement(
      statement([
        ['2026-09-03', 'Harbor Ferry', -36],
        ['2026-09-04', 'Harbor Market', -85],
      ]),
    );
    await expect.poll(() => app.accounts.statement()).toMatchObject({ added: 2, canImport: true });

    await network.loseNextResponse('POST', /\/api\/accounts\/\d+\/onezero\/import/);
    await app.accounts.importStatement();
    await expect.poll(() => app.accounts.statementError()).not.toBeNull();
    expect(await app.accounts.statement()).toMatchObject({ canImport: true });

    await app.accounts.importStatement();
    await expect.poll(() => app.accounts.statementError()).toBeNull();
    await expect
      .poll(async () => (await app.accounts.accounts()).find((row) => row.name === name)?.synced)
      .toBe(true);
    expect(await savedTransactions(backend, 'Harbor Ferry')).toHaveLength(1);
    expect(await savedTransactions(backend, 'Harbor Market')).toHaveLength(1);
  });

  test('gives imported transactions the account owner, categorizes them, and updates last sync', async ({
    app,
    backend,
  }) => {
    const memberTwoAccount = 'Member Two One';
    const { account } = await backend.send<{ account: { id: number } }>('POST', '/accounts', {
      companyId: 'oneZero',
      displayName: memberTwoAccount,
      memberId: 2,
      credentials: { email: 'e2e@example.com', password: 'right' },
    });

    await app.accounts.open();
    expect(await app.accounts.accounts()).toContainEqual({
      name: memberTwoAccount,
      owner: 'Member 2',
      synced: false,
      balance: null,
    });
    await app.accounts.openAccount(memberTwoAccount);
    await app.accounts.chooseStatement(
      statement([
        ['2026-09-05', 'Harbor Coffee', -24],
        ['2026-09-06', 'Seaside Cinema', -68],
      ]),
    );
    await expect.poll(() => app.accounts.statement()).toMatchObject({ added: 2, canImport: true });
    await app.accounts.importStatement();

    await expect
      .poll(
        async () =>
          (await app.accounts.accounts()).find((row) => row.name === memberTwoAccount)?.synced,
      )
      .toBe(true);
    await expect
      .poll(() => savedTransaction(backend, 'Harbor Coffee'))
      .toMatchObject({
        category: 'cafe-bar',
        expenseOwnerType: 'member',
        expenseOwnerMemberId: 2,
        needsReview: false,
      });
    await expect
      .poll(() => savedTransaction(backend, 'Seaside Cinema'))
      .toMatchObject({
        category: 'entertainment',
        expenseOwnerType: 'member',
        expenseOwnerMemberId: 2,
        needsReview: false,
      });
    const { accounts } = await backend.get<{
      accounts: { id: number; lastScrapedAt: string | null }[];
    }>('/accounts');
    expect(accounts.find((item) => item.id === account.id)?.lastScrapedAt).not.toBeNull();
  });

  test('cannot be closed or confirmed twice while the import is saving', async ({
    app,
    backend,
    network,
  }) => {
    await app.accounts.open();
    await app.accounts.openAccount(name);
    await app.accounts.chooseStatement(statement([['2026-09-03', 'Harbor Ferry', -36]]));
    await expect.poll(() => app.accounts.statement()).toMatchObject({ added: 1, canImport: true });

    const saving = await network.holdResponse('POST', /\/api\/accounts\/\d+\/onezero\/import/);
    await app.accounts.importStatement();
    await expect
      .poll(() => app.accounts.statementControls())
      .toEqual({ open: true, canImport: false, canCancel: false, canChooseFile: false });

    await app.shell.press('Escape');
    expect(await app.accounts.statementControls()).toEqual({
      open: true,
      canImport: false,
      canCancel: false,
      canChooseFile: false,
    });

    await saving.release();
    await expect
      .poll(async () => (await app.accounts.accounts()).find((row) => row.name === name)?.synced)
      .toBe(true);
    expect(await savedTransactions(backend, 'Harbor Ferry')).toHaveLength(1);
  });
});

/** A statement as One Zero exports it; rows are date, description, amount and currency. */
function statement(rows: [date: string, description: string, amount: number, currency?: string][]) {
  const header = [
    'תאריך תנועה',
    'תאריך ערך',
    'סוג פעולה',
    'תיאור',
    'סכום פעולה',
    'מטבע',
    'חיוב/זיכוי',
    'יתרה',
    'אסמכתא',
  ];
  const cells = rows.map(([date, description, amount, currency = 'ILS'], index) => {
    const day = date.split('-').reverse().join('/');
    return [day, day, 'העברות', description, `${amount}`, currency, 'חיוב', '100', `r${index}`];
  });
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([header, ...cells]), 'Statement');
  return {
    name: 'statement.xlsx',
    content: write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
  };
}
