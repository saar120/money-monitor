import { afterEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import {
  insertAccount,
  insertCategory,
  insertMember,
  insertTransaction,
} from '../__tests__/helpers/fixtures.js';
import * as schema from '../db/schema.js';
import { createMobilePublicIdProjector } from './mobile-public-id.js';
import {
  mobileTransactionQuerySchema,
  validateMobileTransactionListEnvelope,
} from './transaction-contract.js';
import { MobileTransactionCursorError } from './transaction-cursor.js';
import { createProductionMobileTransactionPorts } from './transaction-production-ports.js';

const KEY = 'production-mobile-public-id-key-32-chars-minimum';
const CONTEXT = {
  generatedAt: '2026-07-16T08:00:00.000Z',
  financialDate: '2026-07-16',
};
const project = createMobilePublicIdProjector(KEY);

describe('production mobile transaction ports', () => {
  const databases: TestDb[] = [];

  function database(): TestDb {
    const value = createTestDb();
    databases.push(value);
    return value;
  }

  function ports(testDb: TestDb) {
    return createProductionMobileTransactionPorts({ db: testDb.db, publicIdKey: KEY });
  }

  function query(input: Record<string, unknown> = {}) {
    return mobileTransactionQuerySchema.parse(input);
  }

  afterEach(() => {
    databases.splice(0).forEach((value) => value.close());
  });

  it('projects the exact safe list/detail fields without mutating authoritative rows', () => {
    const testDb = database();
    const member = insertMember(testDb.db, { name: 'Saar' });
    const account = insertAccount(testDb.db, {
      memberId: member.id,
      displayName: 'Primary Account',
      accountNumber: '123-4567890123456',
      credentialsRef: 'FORBIDDEN_SECRET_SENTINEL',
    });
    const category = insertCategory(testDb.db, { name: 'groceries', label: 'Groceries' });
    const transaction = insertTransaction(testDb.db, account.id, {
      date: '2026-07-15',
      processedDate: '2026-07-15',
      description: '  רמי   לוי Market  ',
      chargedAmount: -42.5,
      chargedCurrency: '₪',
      category: category.name,
      categorySuggestions: ['food', 'food', 'groceries', 'removed'],
      status: 'completed',
      needsReview: true,
      ignored: true,
      memo: 'PRIVATE_MEMO_SENTINEL',
      meta: 'PRIVATE_META_SENTINEL',
      ownerSource: 'manual',
      ownerConfidence: 0.75,
      ownerReviewReason: 'PRIVATE_OWNER_REASON',
      expenseOwnerType: 'member',
      expenseOwnerMemberId: member.id,
      hash: 'PRIVATE_HASH_SENTINEL',
    });
    const before = testDb.db.select().from(schema.transactions).all();
    const read = ports(testDb);

    expect(read.list(query(), CONTEXT).transactions).toEqual([]);
    const list = read.list(query({ includeExcluded: true }), CONTEXT);
    const detail = read.detail(project('transaction', transaction.id), CONTEXT);

    expect(list.transactions).toEqual([
      {
        id: project('transaction', transaction.id),
        occurredOn: '2026-07-15',
        resourceVersion: 1,
        displayName: 'רמי לוי Market',
        amount: { value: '42.50', currencyCode: 'ILS' },
        direction: 'debit',
        status: 'posted',
        category: { id: project('category', category.id), label: 'Groceries' },
        account: {
          id: project('account', account.id),
          displayName: 'Primary Account',
          identifierMask: '•••• 3456',
        },
        needsReview: true,
        categorySuggestions: ['Food', 'Groceries'],
        excludedFromReports: true,
        effectiveOn: null,
        owner: { kind: 'member', displayName: 'Saar' },
      },
    ]);
    expect(detail).toEqual(list.transactions[0]);
    const serialized = JSON.stringify({ list, detail });
    for (const forbidden of [
      '123-4567890123456',
      'FORBIDDEN_SECRET_SENTINEL',
      'PRIVATE_MEMO_SENTINEL',
      'PRIVATE_META_SENTINEL',
      'PRIVATE_OWNER_REASON',
      'PRIVATE_HASH_SENTINEL',
      'ownerConfidence',
      'accountNumber',
      'accountId',
      'credentialsRef',
      'transactionId',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(testDb.db.select().from(schema.transactions).all()).toEqual(before);
  });

  it('paginates same-date rows by encrypted keyset without duplicates or insertion drift', () => {
    const testDb = database();
    const account = insertAccount(testDb.db, { memberId: null });
    Array.from({ length: 5 }, (_, index) =>
      insertTransaction(testDb.db, account.id, {
        date: '2026-07-15',
        processedDate: '2026-07-15',
        description: `Transaction ${index + 1}`,
      }),
    );
    const read = ports(testDb);
    const first = read.list(query({ limit: 2 }), CONTEXT);
    expect(first.page.hasMore).toBe(true);
    expect(first.page.nextCursor).toMatch(/^cursor_v1_/);

    insertTransaction(testDb.db, account.id, {
      date: '2026-07-14',
      processedDate: '2026-07-14',
      description: 'Backfilled after page one',
    });
    const secondQuery = query({ limit: 2, cursor: first.page.nextCursor });
    const second = read.list(secondQuery, CONTEXT);
    const repeated = read.list(secondQuery, CONTEXT);
    const third = read.list(query({ limit: 2, cursor: second.page.nextCursor }), CONTEXT);
    expect(repeated.transactions).toEqual(second.transactions);
    expect(
      new Set(
        [...first.transactions, ...second.transactions, ...third.transactions].map((v) => v.id),
      ).size,
    ).toBe(5);
    expect([...first.transactions, ...second.transactions, ...third.transactions]).toHaveLength(5);
    expect(third.page).toEqual({ hasMore: false, nextCursor: null });
    expect(() =>
      read.list(query({ limit: 2, cursor: first.page.nextCursor, direction: 'debit' }), CONTEXT),
    ).toThrow(MobileTransactionCursorError);
  });

  it('applies the narrow review patch and returns the updated projection', () => {
    const testDb = database();
    const account = insertAccount(testDb.db);
    const category = insertCategory(testDb.db, { name: 'dining', label: 'Dining' });
    const transaction = insertTransaction(testDb.db, account.id, {
      needsReview: true,
      category: null,
      ignored: false,
    });
    const read = ports(testDb);
    const updated = read.update(
      project('transaction', transaction.id),
      {
        commandId: '00000000-0000-4000-8000-000000000010',
        expectedVersion: 1,
        category: category.label,
        included: false,
        reviewed: true,
      },
      CONTEXT,
    );

    expect(updated).toMatchObject({
      category: { label: 'Dining' },
      needsReview: false,
      excludedFromReports: true,
    });
    expect(testDb.db.select().from(schema.transactions).get()).toMatchObject({
      category: 'dining',
      needsReview: false,
      ignored: true,
    });
  });

  it('uses canonical category ownership without a detached category write', () => {
    const testDb = database();
    const account = insertAccount(testDb.db);
    const category = insertCategory(testDb.db, {
      name: 'dining',
      label: 'Dining',
      defaultOwnerType: 'shared',
    });
    const transaction = insertTransaction(testDb.db, account.id, { needsReview: true });
    const updated = ports(testDb).update(
      project('transaction', transaction.id),
      {
        commandId: '00000000-0000-4000-8000-000000000011',
        expectedVersion: 1,
        category: category.label,
      },
      CONTEXT,
    );
    expect(updated).toMatchObject({
      category: { label: 'Dining' },
      needsReview: false,
      owner: { kind: 'shared' },
      resourceVersion: 2,
    });
  });

  it('treats mixed Hebrew/English and FTS operators as bounded literal prefix tokens', () => {
    const testDb = database();
    const account = insertAccount(testDb.db, { memberId: null });
    insertTransaction(testDb.db, account.id, {
      date: '2026-07-15',
      processedDate: '2026-07-15',
      description: 'רמי לוי Market OR',
    });
    insertTransaction(testDb.db, account.id, {
      date: '2026-07-15',
      processedDate: '2026-07-15',
      description: 'Other Merchant',
    });
    const read = ports(testDb);

    expect(read.list(query({ q: 'רמי Mar' }), CONTEXT).transactions).toHaveLength(1);
    expect(read.list(query({ q: 'OR' }), CONTEXT).transactions[0].displayName).toContain('OR');
    expect(read.list(query({ q: '"*()' }), CONTEXT).transactions).toEqual([]);
    expect(() => read.list(query({ q: 'Market OR' }), CONTEXT)).not.toThrow();
  });

  it('intersects date, direction, status, review, exclusion, and public account filters', () => {
    const testDb = database();
    const accountOne = insertAccount(testDb.db, { memberId: null });
    const accountTwo = insertAccount(testDb.db, { memberId: null });
    const dining = insertCategory(testDb.db, { name: 'dining', label: 'Dining' });
    const groceries = insertCategory(testDb.db, { name: 'groceries', label: 'Groceries' });
    const expected = insertTransaction(testDb.db, accountOne.id, {
      date: '2026-07-10',
      processedDate: '2026-07-10',
      chargedAmount: -50,
      status: 'pending',
      needsReview: true,
      category: dining.name,
    });
    insertTransaction(testDb.db, accountOne.id, {
      date: '2026-07-11',
      processedDate: '2026-07-11',
      chargedAmount: 50,
      status: 'completed',
      needsReview: false,
      category: groceries.name,
    });
    insertTransaction(testDb.db, accountTwo.id, {
      date: '2026-07-10',
      processedDate: '2026-07-10',
      chargedAmount: -50,
      status: 'pending',
      needsReview: true,
      category: dining.name,
    });
    const read = ports(testDb);
    const result = read.list(
      query({
        startDate: '2026-07-01',
        endDate: '2026-07-10',
        direction: 'debit',
        status: 'pending',
        needsReview: true,
        accountId: project('account', accountOne.id),
        category: dining.label,
      }),
      CONTEXT,
    );

    expect(result.transactions.map((value) => value.id)).toEqual([
      project('transaction', expected.id),
    ]);
    expect(
      read.list(query({ accountId: project('account', 999_999) }), CONTEXT).transactions,
    ).toEqual([]);
  });

  it('filters transactions using every category assigned to a budget', () => {
    const testDb = database();
    const account = insertAccount(testDb.db, { memberId: null });
    const dining = insertCategory(testDb.db, { name: 'dining', label: 'Dining' });
    const groceries = insertCategory(testDb.db, { name: 'groceries', label: 'Groceries' });
    const housing = insertCategory(testDb.db, { name: 'housing-extra', label: 'Housing extra' });
    const expected = [dining, groceries].map((category) =>
      insertTransaction(testDb.db, account.id, {
        date: '2026-07-10',
        processedDate: '2026-07-10',
        category: category.name,
      }),
    );
    insertTransaction(testDb.db, account.id, {
      date: '2026-07-10',
      processedDate: '2026-07-10',
      category: housing.name,
    });

    const result = ports(testDb).list(
      query({ categories: [dining.name, groceries.name], direction: 'debit' }),
      CONTEXT,
    );

    expect(result.transactions.map((transaction) => transaction.id).sort()).toEqual(
      expected.map((transaction) => project('transaction', transaction.id)).sort(),
    );
  });

  it('filters uncategorized transactions by their mobile display label', () => {
    const testDb = database();
    const account = insertAccount(testDb.db, { memberId: null });
    const uncategorized = insertTransaction(testDb.db, account.id, {
      category: null,
      description: 'Needs a category',
    });
    insertTransaction(testDb.db, account.id, {
      category: insertCategory(testDb.db, { name: 'dining', label: 'Dining' }).name,
      description: 'Already categorized',
    });

    const result = ports(testDb).list(query({ category: 'Uncategorized' }), CONTEXT);

    expect(result.transactions.map((value) => value.id)).toEqual([
      project('transaction', uncategorized.id),
    ]);
  });

  it('filters and orders by the canonical effective reporting date', () => {
    const testDb = database();
    const account = insertAccount(testDb.db, { memberId: null });
    const movedIntoJuly = insertTransaction(testDb.db, account.id, {
      date: '2026-06-30',
      effectiveDate: '2026-07-10',
      processedDate: '2026-06-30',
      description: 'Moved into July',
    });
    insertTransaction(testDb.db, account.id, {
      date: '2026-07-10',
      effectiveDate: '2026-06-30',
      processedDate: '2026-07-10',
      description: 'Moved out of July',
    });

    const result = ports(testDb).list(
      query({ startDate: '2026-07-01', endDate: '2026-07-31' }),
      CONTEXT,
    );

    expect(result.transactions.map((transaction) => transaction.id)).toEqual([
      project('transaction', movedIntoJuly.id),
    ]);
  });

  it('excludes future installment rows before limiting and hides future detail', () => {
    const testDb = database();
    const account = insertAccount(testDb.db, { memberId: null });
    const occurred = insertTransaction(testDb.db, account.id, {
      date: CONTEXT.financialDate,
      processedDate: CONTEXT.financialDate,
      description: 'Occurred today',
    });
    const future = insertTransaction(testDb.db, account.id, {
      date: '2026-08-01',
      processedDate: '2026-08-01',
      description: 'Future installment',
      installmentNumber: 2,
      installmentTotal: 3,
    });
    const read = ports(testDb);

    expect(read.list(query({ limit: 1 }), CONTEXT).transactions[0].id).toBe(
      project('transaction', occurred.id),
    );
    expect(read.detail(project('transaction', future.id), CONTEXT)).toBeNull();
    expect(read.detail(project('transaction', 999_999), CONTEXT)).toBeNull();
  });
  it('replays the accepted mobile projection before visibility and display-name validation', () => {
    const testDb = database();
    const member = insertMember(testDb.db, { name: 'Synthetic owner' });
    const account = insertAccount(testDb.db);
    const category = insertCategory(testDb.db, { name: 'synthetic', label: 'Synthetic category' });
    const row = insertTransaction(testDb.db, account.id, {
      date: '2026-07-15',
      processedDate: '2026-07-15',
    });
    const adapter = ports(testDb);
    const id = project('transaction', row.id);
    const patch = {
      commandId: '11111111-1111-4111-8111-111111111112',
      expectedVersion: 1,
      category: category.label,
      owner: member.name,
      effectiveDate: '2026-08-01',
    };
    const context = { ...CONTEXT, clientId: 'synthetic-phone' };
    const accepted = adapter.update(id, patch, context);
    expect(accepted?.resourceVersion).toBe(2);
    expect(adapter.detail(id, context)).toBeNull();
    testDb.sqlite
      .prepare('UPDATE categories SET label = ? WHERE id = ?')
      .run('Renamed category', category.id);
    testDb.sqlite
      .prepare('UPDATE members SET name = ?, is_active = 0 WHERE id = ?')
      .run('Renamed owner', member.id);
    expect(adapter.update(id, patch, context)).toEqual(accepted);
    expect(testDb.db.select().from(schema.mutationReceipts).all()).toHaveLength(1);
    expect(testDb.db.select().from(schema.transactions).get()?.resourceVersion).toBe(2);
  });

  it('saves and searches user notes while keeping bank memos private, and categorizes visible selections', async () => {
    const testDb = database();
    const account = insertAccount(testDb.db);
    const category = insertCategory(testDb.db, { name: 'gifts', label: 'Gifts' });
    const visible = insertTransaction(testDb.db, account.id, {
      date: '2026-07-15',
      processedDate: '2026-07-15',
      description: 'Bit transfer',
      memo: 'PRIVATE_MEMO_SENTINEL',
    });
    const future = insertTransaction(testDb.db, account.id, {
      date: '2026-08-01',
      processedDate: '2026-08-01',
      description: 'Future charge',
    });
    const adapter = ports(testDb);
    const visibleId = project('transaction', visible.id);
    const futureId = project('transaction', future.id);

    const noted = adapter.update(
      visibleId,
      {
        commandId: '11111111-1111-4111-8111-111111111199',
        expectedVersion: 1,
        note: 'Birthday gift 4580123456789012',
      },
      { ...CONTEXT, clientId: 'synthetic-phone' },
    );
    expect(noted?.note).toBe('Birthday gift •••• 9012');
    expect(adapter.list(query({ q: 'Birthday' }), CONTEXT).transactions.map((t) => t.id)).toEqual([
      visibleId,
    ]);
    expect(adapter.list(query({ q: 'PRIVATE_MEMO_SENTINEL' }), CONTEXT).transactions).toEqual([]);

    const seenIds: number[] = [];
    const categorized = await adapter.categorize([visibleId, futureId], CONTEXT, async (ids) => {
      seenIds.push(...ids);
      testDb.sqlite
        .prepare('UPDATE transactions SET category = ? WHERE id = ?')
        .run(category.name, ids[0]);
      return { categorized: ids.length };
    });
    expect(seenIds).toEqual([visible.id]);
    expect(categorized.categorized).toBe(1);
    expect(categorized.transactions).toHaveLength(1);
    expect(categorized.transactions[0]?.category?.label).toBe('Gifts');

    // Reject mobile writes whose projection would omit the note text, without mutating SQLite,
    // while preserving read-side redaction for notes already stored by desktop.
    const tokenLikeOrderRef = 'ORDER_'.padEnd(43, 'A');
    expect(tokenLikeOrderRef).toHaveLength(43);
    expect(() =>
      adapter.update(
        visibleId,
        {
          commandId: '11111111-1111-4111-8111-111111111200',
          expectedVersion: categorized.transactions[0]!.resourceVersion,
          note: tokenLikeOrderRef,
        },
        { ...CONTEXT, clientId: 'synthetic-phone' },
      ),
    ).toThrow(/validation_error/);
    expect(
      testDb.sqlite.prepare('SELECT note FROM transactions WHERE id = ?').get(visible.id),
    ).toEqual({ note: 'Birthday gift 4580123456789012' });

    testDb.sqlite
      .prepare('UPDATE transactions SET note = ? WHERE id = ?')
      .run(tokenLikeOrderRef, visible.id);
    const listEnvelope = validateMobileTransactionListEnvelope({
      data: adapter.list(query(), CONTEXT),
      meta: {
        apiVersion: '1',
        generatedAt: '2026-07-16T08:00:00.000Z',
        source: 'live',
        server: { id: '22222222-2222-4222-8222-222222222222', protocolVersion: 1 },
      },
    });
    expect(listEnvelope.success).toBe(true);
    if (listEnvelope.success) {
      expect(listEnvelope.data.data.transactions[0]?.note).toBeUndefined();
    }
  });
});
