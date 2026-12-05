import { eq } from 'drizzle-orm';
import { config } from '../../config.js';
import { transactions } from '../../db/schema.js';
import { createTestDb, type TestDb } from '../../__tests__/helpers/db.js';
import { insertAccount, insertTransaction } from '../../__tests__/helpers/fixtures.js';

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

const { batchCategorize, categorizeTransactionsByIds, CategorizationContextChangedError } =
  await import('./index.js');

describe('categorization provider seam', () => {
  beforeEach(() => {
    testDb = createTestDb();
    config.CATEGORIZATION_PROVIDER = 'llm';
    llmMock.mockReset();
    typeSafeMock.mockReset();
    applyOwnershipMock.mockReset();
  });

  afterEach(() => testDb.close());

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
