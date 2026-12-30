import { MissingCategorizationCredentials } from './types.js';
import { randomUUID } from 'node:crypto';
import { reviewState } from '../../shared/transaction-review.js';
import { saveReviewDecision, undoReviewDecision } from '../../services/transaction-review.js';
import { eq } from 'drizzle-orm';
import { config } from '../../config.js';
import { transactions } from '../../db/schema.js';
import { createTestDb, type TestDb } from '../../__tests__/helpers/db.js';
import {
  insertAccount,
  insertCategory,
  insertTransaction,
} from '../../__tests__/helpers/fixtures.js';

let testDb: TestDb;
const { llmMock, typeSafeMock, applyOwnershipMock } = vi.hoisted(() => ({
  llmMock: vi.fn(),
  typeSafeMock: vi.fn(),
  applyOwnershipMock: vi.fn(),
}));

vi.mock('../../db/connection.js', () => ({
  get db() {
    return testDb.db;
  },
}));
vi.mock('../../services/ownership.js', () => ({ applyOwnership: applyOwnershipMock }));
vi.mock('./llm.js', () => ({ categorizeWithLlm: llmMock }));
vi.mock('./typesafe.js', () => ({ categorizeWithTypeSafe: typeSafeMock }));

const {
  batchCategorize,
  recategorize,
  categorizeTransactionsByIds,
  CategorizationContextChangedError,
} = await import('./index.js');

describe('categorization provider seam', () => {
  beforeEach(() => {
    testDb = createTestDb();
    config.CATEGORIZATION_PROVIDER = 'llm';
    config.TYPESAFE_API_KEY = 'synthetic';
    llmMock.mockReset();
    typeSafeMock.mockReset();
    applyOwnershipMock.mockReset();
  });

  afterEach(() => {
    testDb.close();
    vi.unstubAllGlobals();
  });

  it('keeps the existing LLM adapter as the default provider', async () => {
    const account = insertAccount(testDb.db);
    const row = insertTransaction(testDb.db, account.id);
    llmMock.mockResolvedValue([{ id: row.id, category: 'food', confidence: 0.9 }]);

    await expect(batchCategorize()).resolves.toEqual({ categorized: 1 });
    expect(llmMock).toHaveBeenCalledOnce();
    expect(typeSafeMock).not.toHaveBeenCalled();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, row.id)).get()?.category,
    ).toBe('food');
  });

  it('uses the existing low-confidence review behavior for TypeSafe predictions', async () => {
    config.CATEGORIZATION_PROVIDER = 'typesafe';
    const account = insertAccount(testDb.db);
    const row = insertTransaction(testDb.db, account.id);
    typeSafeMock.mockResolvedValue([{ id: row.id, category: 'food', confidence: 0.79 }]);

    await batchCategorize();
    const updated = testDb.db.select().from(transactions).where(eq(transactions.id, row.id)).get();
    expect(updated).toMatchObject({
      category: 'food',
      confidence: 0.79,
      needsReview: true,
      reviewReason: 'Low confidence categorization',
    });
    expect(applyOwnershipMock).toHaveBeenCalledWith({ ids: [row.id] });
  });

  it('does not update any transactions when a TypeSafe chunk fails', async () => {
    config.CATEGORIZATION_PROVIDER = 'typesafe';
    const account = insertAccount(testDb.db);
    const first = insertTransaction(testDb.db, account.id);
    const second = insertTransaction(testDb.db, account.id);
    typeSafeMock.mockRejectedValue(new Error('TypeSafe request failed with status 529'));

    await expect(batchCategorize()).rejects.toThrow('status 529');
    const rows = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, account.id))
      .all();
    expect(rows.find(({ id }) => id === first.id)?.category).toBeNull();
    expect(rows.find(({ id }) => id === second.id)?.category).toBeNull();
    expect(applyOwnershipMock).not.toHaveBeenCalled();
  });
  it('drops a delayed prediction after a human edit advances the resource version', async () => {
    const account = insertAccount(testDb.db);
    const row = insertTransaction(testDb.db, account.id);
    let finish!: (value: Array<{ id: number; category: string; confidence: number }>) => void;
    llmMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const classification = batchCategorize();
    await Promise.resolve();
    testDb.db
      .update(transactions)
      .set({ category: 'human', ignored: true, inclusionSource: 'manual' })
      .where(eq(transactions.id, row.id))
      .run();
    finish([{ id: row.id, category: 'food', confidence: 0.5 }]);
    await expect(classification).resolves.toEqual({ categorized: 0 });
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, row.id)).get(),
    ).toMatchObject({
      category: 'human',
      ignored: true,
      inclusionSource: 'manual',
      needsReview: false,
      resourceVersion: 2,
    });
    expect(applyOwnershipMock).not.toHaveBeenCalled();
  });

  it('learns a review immediately and removes its influence on Undo, including local copies', async () => {
    const account = insertAccount(testDb.db);
    const original = insertTransaction(testDb.db, account.id, {
      description: 'שוק - Market',
      category: 'shopping',
      categorySource: 'provider',
      needsReview: true,
    });
    const decision = saveReviewDecision(original.id, {
      commandId: randomUUID(),
      expectedVersion: original.resourceVersion,
      expected: reviewState(original),
      category: 'food',
      ownerType: 'shared',
    });
    await expect(recategorize()).resolves.toEqual({ categorized: 0 });
    const repeat = insertTransaction(testDb.db, account.id, {
      description: 'שוק MARKET',
      ignored: true,
      inclusionSource: 'manual',
    });
    await expect(batchCategorize()).resolves.toEqual({ categorized: 1 });
    expect(llmMock).not.toHaveBeenCalled();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, repeat.id)).get(),
    ).toMatchObject({
      category: 'food',
      categorySource: 'local',
      ignored: true,
    });
    undoReviewDecision(original.id, {
      ...decision.undo,
      commandId: randomUUID(),
      expectedVersion: decision.transaction.resourceVersion,
    });
    const next = insertTransaction(testDb.db, account.id, { description: original.description });
    llmMock.mockResolvedValue([{ id: next.id, category: 'shopping' }]);
    await batchCategorize();
    expect(llmMock).toHaveBeenCalledOnce();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, next.id)).get(),
    ).toMatchObject({
      categorySource: 'provider',
      needsReview: true,
    });
  });

  it('commits repeats before a provider failure and retries only the unknown merchant', async () => {
    const { id } = insertAccount(testDb.db);
    insertTransaction(testDb.db, id, { description: 'Grocery Store', category: 'food' });
    const repeat = insertTransaction(testDb.db, id, { description: 'Grocery Store' });
    const unknown = insertTransaction(testDb.db, id, { description: 'Unknown' });
    llmMock
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ id: unknown.id, category: 'transfer', confidence: 0.9 }]);
    await expect(batchCategorize()).rejects.toThrow('offline');
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, repeat.id)).get()?.category,
    ).toBe('food');
    await expect(batchCategorize()).resolves.toEqual({ categorized: 1 });
    for (const [input] of llmMock.mock.calls) expect(input.transactions).toEqual([unknown]);
  });

  it('keeps ambiguous payments included and learns repeated recipient choices', async () => {
    const account = insertAccount(testDb.db);
    const payment = { description: 'BIT', memo: 'Recipient' };
    const first = insertTransaction(testDb.db, account.id, payment);
    const second = insertTransaction(testDb.db, account.id, payment);
    await batchCategorize();
    for (const { id } of [first, second]) {
      const row = testDb.db.select().from(transactions).where(eq(transactions.id, id)).get()!;
      expect(row).toMatchObject({
        needsReview: true,
        ignored: false,
        category: 'other',
        categorySuggestions: ['food', 'shopping', 'housing'],
      });
      saveReviewDecision(id, {
        commandId: randomUUID(),
        expectedVersion: row.resourceVersion,
        expected: reviewState(row),
        category: 'food',
        ownerType: 'shared',
      });
    }
    const repeat = insertTransaction(testDb.db, account.id, payment);
    insertCategory(testDb.db, { name: 'rent', label: 'Rent' });
    const purpose = insertTransaction(testDb.db, account.id, {
      description: 'PayBox',
      memo: 'rent',
    });
    await batchCategorize();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, repeat.id)).get(),
    ).toMatchObject({ category: 'food', needsReview: false });
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, purpose.id)).get(),
    ).toMatchObject({ category: 'rent', needsReview: false });
    expect(llmMock).not.toHaveBeenCalled();
  });

  it('matches original currency and partial refunds but reviews unsupported card credits', async () => {
    const account = insertAccount(testDb.db, { accountType: 'credit_card' });
    const merchant = { description: 'Bookshop TLV', originalCurrency: 'USD' };
    insertTransaction(testDb.db, account.id, {
      ...merchant,
      category: 'shopping',
      originalAmount: -30,
      chargedAmount: -110,
    });
    const fx = insertTransaction(testDb.db, account.id, {
      ...merchant,
      originalAmount: 30,
      chargedAmount: 102,
    });
    const partial = insertTransaction(testDb.db, account.id, {
      ...merchant,
      description: 'Bookshop Refund TLV',
      originalAmount: 10,
      chargedAmount: 37,
    });
    const unknown = insertTransaction(testDb.db, account.id, {
      description: 'Unknown credit',
      chargedAmount: 42,
    });
    await batchCategorize();
    for (const { id } of [fx, partial])
      expect(
        testDb.db.select().from(transactions).where(eq(transactions.id, id)).get(),
      ).toMatchObject({ category: 'shopping', needsReview: false });
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, unknown.id)).get(),
    ).toMatchObject({ needsReview: true, category: 'other' });
    expect(llmMock).not.toHaveBeenCalled();
  });

  it('works offline on first import and keeps unknown purchases in review', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    insertCategory(testDb.db, { name: 'groceries', label: 'Groceries' });
    for (const description of ['טיב טעם', 'שופרסל סניף חדש', 'Unknown Company'])
      insertTransaction(testDb.db, id, { description });
    await expect(batchCategorize()).resolves.toEqual({ categorized: 3 });
    expect(
      testDb.db
        .select({ category: transactions.category, review: transactions.needsReview })
        .from(transactions)
        .orderBy(transactions.id)
        .all(),
    ).toEqual([
      { category: 'groceries', review: false },
      { category: 'groceries', review: false },
      { category: 'other', review: true },
    ]);
    expect(llmMock).not.toHaveBeenCalled();
    expect(typeSafeMock).not.toHaveBeenCalled();
  });

  it('recognizes new names offline and offers conflicting corrections for review', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    insertCategory(testDb.db, { name: 'restaurants' });
    const business = 'Synthetic Stationery Corner';
    insertTransaction(testDb.db, id, {
      description: business + ' 1',
      category: 'shopping',
      categorySource: 'manual',
    });
    insertTransaction(testDb.db, id, { description: business + ' 2' });
    insertTransaction(testDb.db, id, { description: 'פיצה SyntheticName' });
    const mixed = 'Synthetic Multipurpose';
    for (const category of ['shopping', 'food'])
      insertTransaction(testDb.db, id, { description: mixed, category, categorySource: 'manual' });
    insertTransaction(testDb.db, id, { description: mixed });
    await batchCategorize();
    const results = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.categorySource, 'local'))
      .orderBy(transactions.id)
      .all();
    expect(results).toMatchObject([
      { category: 'shopping', needsReview: false },
      { category: 'restaurants', needsReview: false },
      { needsReview: true, categorySuggestions: expect.arrayContaining(['shopping', 'food']) },
    ]);
    expect(llmMock).not.toHaveBeenCalled();
  });

  it('rechecks an old one-off choice until it is confirmed in a second month', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    const description = 'Synthetic workshop';
    insertTransaction(testDb.db, id, {
      description,
      date: '2026-01-01',
      category: 'shopping',
      categorySource: 'manual',
    });
    const second = insertTransaction(testDb.db, id, { description, date: '2026-04-01' });
    await batchCategorize();
    const row = testDb.db.select().from(transactions).where(eq(transactions.id, second.id)).get()!;
    expect(row).toMatchObject({ needsReview: true, categorySuggestions: ['shopping'] });
    saveReviewDecision(row.id, {
      commandId: randomUUID(),
      expectedVersion: row.resourceVersion,
      expected: reviewState(row),
      category: 'shopping',
      ownerType: 'shared',
    });
    const next = insertTransaction(testDb.db, id, { description, date: '2026-08-01' });
    await batchCategorize();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, next.id)).get(),
    ).toMatchObject({ needsReview: false, category: 'shopping' });
  });

  it('requires consistent bank transfers on separate dates in the same account', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const bank = insertAccount(testDb.db);
    const other = insertAccount(testDb.db);
    const transfer = { description: 'העברה למועדון השכונה', category: 'food' };
    for (const date of ['2026-01-01', '2026-02-01']) {
      insertTransaction(testDb.db, bank.id, { ...transfer, date });
      insertTransaction(testDb.db, other.id, { ...transfer, date: '2026-02-01' });
    }
    const incoming = { description: transfer.description, date: '2026-03-01', chargedAmount: -150 };
    const repeat = insertTransaction(testDb.db, bank.id, incoming);
    const duplicate = insertTransaction(testDb.db, other.id, incoming);
    await batchCategorize();
    const read = (id: number) =>
      testDb.db.select().from(transactions).where(eq(transactions.id, id)).get();
    expect(read(repeat.id)).toMatchObject({ category: 'food', needsReview: false });
    expect(read(duplicate.id)?.needsReview).toBe(true);

    insertTransaction(testDb.db, bank.id, {
      ...transfer,
      date: '2026-03-02',
      category: 'shopping',
    });
    const conflict = insertTransaction(testDb.db, bank.id, { ...incoming, date: '2026-04-01' });
    await batchCategorize();
    expect(read(conflict.id)?.needsReview).toBe(true);
  });

  it('learns issuer sectors from distinct merchants only within an account', async () => {
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    const other = insertAccount(testDb.db, { accountType: 'credit_card' });
    const meta = JSON.stringify({ bankCategory: 'Sector A' });
    for (let i = 0; i < 6; i++)
      insertTransaction(testDb.db, id, {
        description: 'Historical ' + i,
        meta,
        category: 'health',
      });
    const first = insertTransaction(testDb.db, id, { description: 'Unknown pharmacy', meta });
    const second = insertTransaction(testDb.db, other.id, { description: 'Unrelated', meta });
    llmMock.mockResolvedValue([{ id: second.id, category: 'food', confidence: 0.9 }]);
    await batchCategorize();
    expect(llmMock.mock.calls[0][0].transactions).toEqual([second]);
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, first.id)).get()?.category,
    ).toBe('health');
  });
  it('keeps generic prefixes, legacy Other and disputed recipients in review', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    insertCategory(testDb.db, { name: 'restaurants' });
    insertCategory(testDb.db, { name: 'fuel' });
    const bit = { description: 'BIT', memo: 'Recipient' };
    for (const category of ['food', 'other'])
      insertTransaction(testDb.db, id, { ...bit, category, categorySource: 'manual' });
    insertTransaction(testDb.db, id, { description: 'Mystery Shop', category: 'other' });
    for (const row of [
      bit,
      { description: 'ISRAEL' },
      { description: 'ISRAEL POST' },
      { description: 'STUDIO PILATES TLV' },
      { description: 'DISCOUNT BANK FEE' },
      { description: 'דיסקאונט שירות' },
      { description: 'ETHIOPIAN AIRLINES' },
      { description: 'BERLIN HOTEL' },
      { description: 'Mystery Shop' },
    ])
      insertTransaction(testDb.db, id, row);
    await batchCategorize();
    const reviews = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.needsReview, true))
      .all();
    expect(reviews).toHaveLength(9);
  });

  it('honors repeated corrections for card credits and payment memos with misleading keywords', async () => {
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    insertCategory(testDb.db, { name: 'rent' });
    for (const row of [
      { description: 'BIT', memo: 'rent', chargedAmount: -25 },
      { description: 'Cashback', chargedAmount: 25 },
    ]) {
      for (const date of ['2026-01-01', '2026-02-01'])
        insertTransaction(testDb.db, id, {
          ...row,
          date,
          category: 'food',
          categorySource: 'manual',
        });
      insertTransaction(testDb.db, id, { ...row, date: '2026-03-01' });
    }
    await batchCategorize();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.categorySource, 'local')).all(),
    ).toMatchObject([
      { category: 'food', needsReview: false },
      { category: 'food', needsReview: false },
    ]);
  });

  it('preserves existing labels on offline review and honors an explicit provider retry', async () => {
    const { id } = insertAccount(testDb.db);
    const row = insertTransaction(testDb.db, id, { description: 'BIT', category: 'shopping' });
    config.CATEGORIZATION_PROVIDER = 'local';
    expect(await recategorize()).toEqual({ categorized: 0 });
    expect(testDb.db.select().from(transactions).get()?.category).toBe('shopping');
    config.CATEGORIZATION_PROVIDER = 'llm';
    llmMock.mockResolvedValue([{ id: row.id, category: 'food', confidence: 0.95 }]);
    await recategorize();
    expect(testDb.db.select().from(transactions).get()?.category).toBe('food');
  });

  it('keeps valid provider answers and queues only missing answers', async () => {
    const { id } = insertAccount(testDb.db);
    const first = insertTransaction(testDb.db, id);
    insertTransaction(testDb.db, id);
    llmMock.mockResolvedValue([{ id: first.id, category: 'food', confidence: 0.95 }]);
    await batchCategorize();
    expect(testDb.db.select().from(transactions).orderBy(transactions.id).all()).toMatchObject([
      { category: 'food', needsReview: false },
      { category: 'other', needsReview: true },
    ]);
  });

  it('categorizes selected transaction IDs even when already categorized and passes user notes', async () => {
    const account = insertAccount(testDb.db);
    const categorized = insertTransaction(testDb.db, account.id, {
      category: 'other',
      note: 'Weekly groceries from corner market',
    });
    const uncategorized = insertTransaction(testDb.db, account.id, {
      category: null,
    });
    const untouched = insertTransaction(testDb.db, account.id, {
      category: 'other',
    });
    llmMock.mockResolvedValue([
      { id: categorized.id, category: 'food', confidence: 0.95 },
      { id: uncategorized.id, category: 'food', confidence: 0.88 },
    ]);

    const result = await categorizeTransactionsByIds([categorized.id, uncategorized.id]);
    expect(result.categorized).toBe(2);
    expect(result.transactions.map((row) => ({ id: row.id, category: row.category }))).toEqual(
      expect.arrayContaining([
        { id: categorized.id, category: 'food' },
        { id: uncategorized.id, category: 'food' },
      ]),
    );
    expect(llmMock.mock.calls[0][0].transactions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: categorized.id,
          note: 'Weekly groceries from corner market',
        }),
      ]),
    );
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, untouched.id)).get()
        ?.category,
    ).toBe('other');
  });

  it('rejects categorizeTransactionsByIds with context_changed when the active database switches mid-flight or between batches', async () => {
    const demoDb = testDb;
    const realDb = createTestDb();
    try {
      const demoAccount = insertAccount(demoDb.db);
      const demoRow = insertTransaction(demoDb.db, demoAccount.id, {
        description: 'Demo Coffee',
        note: 'Demo note',
      });
      const realAccount = insertAccount(realDb.db);
      const realRow = insertTransaction(realDb.db, realAccount.id, {
        description: 'Real Salary',
        note: 'Private real note',
      });

      // Capture originating context token from a completed first batch in demo DB.
      llmMock.mockResolvedValueOnce([{ id: demoRow.id, category: 'food', confidence: 0.95 }]);
      const firstBatch = await categorizeTransactionsByIds([demoRow.id]);
      expect(firstBatch.contextToken).toBeTruthy();

      // Switch to real DB mid-flight during a batch.
      let finish!: (value: Array<{ id: number; category: string; confidence: number }>) => void;
      llmMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const pending = categorizeTransactionsByIds([demoRow.id], firstBatch.contextToken);
      await Promise.resolve();
      testDb = realDb;
      finish([{ id: demoRow.id, category: 'other', confidence: 0.95 }]);
      await expect(pending).rejects.toBeInstanceOf(CategorizationContextChangedError);

      // A follow-up batch carrying the demo context token is rejected before touching real DB rows.
      await expect(
        categorizeTransactionsByIds([realRow.id], firstBatch.contextToken),
      ).rejects.toBeInstanceOf(CategorizationContextChangedError);
      expect(
        realDb.db.select().from(transactions).where(eq(transactions.id, realRow.id)).get()
          ?.category,
      ).toBeNull();
    } finally {
      testDb = demoDb;
      realDb.close();
    }
  });

  it('uses offline rules when explicit categorization has no credentials', async () => {
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    insertCategory(testDb.db, { name: 'groceries' });
    const row = insertTransaction(testDb.db, id, { description: 'שופרסל' });
    llmMock.mockRejectedValue(new MissingCategorizationCredentials());
    const result = await categorizeTransactionsByIds([row.id]);
    expect(result.transactions[0]).toMatchObject({
      category: 'groceries',
      categorySource: 'local',
    });
  });

  it('keeps one-off credit corrections and manual Other choices in review', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const { id } = insertAccount(testDb.db, { accountType: 'credit_card' });
    for (const row of [
      { description: 'Account rebate', chargedAmount: 10, category: 'food' },
      { description: 'Unidentified', chargedAmount: -20, category: 'other' },
    ]) {
      insertTransaction(testDb.db, id, { ...row, date: '2026-01-01', categorySource: 'manual' });
      insertTransaction(testDb.db, id, { ...row, date: '2026-01-02', category: null });
    }
    await batchCategorize();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.needsReview, true)).all(),
    ).toHaveLength(2);
  });

  it('recovers from a past conflict after three consistent dates', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const { id } = insertAccount(testDb.db);
    const description = 'Example workshop';
    for (const [index, category] of ['food', 'shopping', 'shopping', 'shopping'].entries()) {
      insertTransaction(testDb.db, id, {
        description,
        date: '2026-01-0' + (index + 1),
        category,
        categorySource: 'manual',
      });
    }
    const row = insertTransaction(testDb.db, id, { description });
    await batchCategorize();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, row.id)).get(),
    ).toMatchObject({ category: 'shopping', needsReview: false });
  });

  it('keeps generic incoming transfers in review after two manual choices', async () => {
    config.CATEGORIZATION_PROVIDER = 'local';
    const { id } = insertAccount(testDb.db);
    const description = 'העברה בנקאית';
    for (const date of ['2026-01-01', '2026-02-01'])
      insertTransaction(testDb.db, id, {
        description,
        date,
        chargedAmount: 500,
        category: 'food',
        categorySource: 'manual',
      });
    const row = insertTransaction(testDb.db, id, {
      description,
      date: '2026-03-01',
      chargedAmount: 200,
    });
    await batchCategorize();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, row.id)).get()?.needsReview,
    ).toBe(true);
  });

  it('learns bank reimbursement credits from two manual dates on the same account', async () => {
    const { id } = insertAccount(testDb.db);
    const credit = { description: 'העברה החזר הוצאות', chargedAmount: 500 };
    for (const date of ['2026-01-01', '2026-02-01'])
      insertTransaction(testDb.db, id, {
        ...credit,
        date,
        category: 'food',
        categorySource: 'manual',
      });
    const row = insertTransaction(testDb.db, id, { ...credit, date: '2026-03-01' });
    const other = insertTransaction(testDb.db, insertAccount(testDb.db).id, {
      ...credit,
      date: '2026-03-01',
    });
    await batchCategorize();
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, other.id)).get()?.needsReview,
    ).toBe(true);
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, row.id)).get(),
    ).toMatchObject({ category: 'food', needsReview: false });
  });

  it('keeps an empty multi-row provider response retryable', async () => {
    const { id } = insertAccount(testDb.db);
    insertTransaction(testDb.db, id);
    insertTransaction(testDb.db, id);
    llmMock.mockResolvedValue([]);
    await expect(batchCategorize()).rejects.toThrow('no predictions');
    expect(
      testDb.db
        .select()
        .from(transactions)
        .all()
        .every((row) => row.category === null),
    ).toBe(true);
  });

  it('resumes imports after a failed chunk and sends an empty answer to review', async () => {
    const { id } = insertAccount(testDb.db);
    const ids = Array.from({ length: 51 }, () => insertTransaction(testDb.db, id).id);
    llmMock
      .mockResolvedValueOnce(
        ids.slice(0, 50).map((id) => ({ id, category: 'food', confidence: 0.95 })),
      )
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([]);
    await expect(batchCategorize(51)).rejects.toThrow('offline');
    await batchCategorize(51);
    expect(llmMock.mock.calls[2][0].transactions).toHaveLength(1);
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, ids[50])).get()?.needsReview,
    ).toBe(true);
  });

  it('does not commit earlier chunks when a later chunk fails during multi-chunk categorization', async () => {
    const account = insertAccount(testDb.db);
    const ids: number[] = [];
    for (let i = 0; i < 55; i++) {
      ids.push(insertTransaction(testDb.db, account.id, { category: null }).id);
    }

    llmMock
      .mockResolvedValueOnce(
        ids.slice(0, 50).map((id) => ({ id, category: 'food', confidence: 0.9 })),
      )
      .mockRejectedValueOnce(new Error('Provider error on second chunk'));

    await expect(categorizeTransactionsByIds(ids)).rejects.toThrow(
      'Provider error on second chunk',
    );
    const rows = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, account.id))
      .all();
    expect(rows.every((row) => row.category === null)).toBe(true);
    expect(applyOwnershipMock).not.toHaveBeenCalled();
  });
});
