import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import { insertAccount, insertMember, insertTransaction } from '../__tests__/helpers/fixtures.js';
import { transactions, postImportJobs, accounts } from '../db/schema.js';
import type { ScraperTransaction } from '../shared/types.js';
import { computeLegacyTransactionHash } from '../services/transaction-identity.js';

let testDb: TestDb;
const scrape = vi.fn();

vi.mock('../db/connection.js', () => ({
  get db() {
    return testDb.db;
  },
}));
vi.mock('israeli-bank-scrapers-core', () => ({
  CompanyTypes: { oneZero: 'oneZero' },
  createScraper: () => ({ scrape }),
}));
vi.mock('./credential-store.js', () => ({ getCredentials: () => ({}) }));
vi.mock('./chromium.js', () => ({ ensureChromium: async () => '/chromium' }));
vi.mock('../services/ownership.js', () => ({ applyOwnership: vi.fn() }));

const { scrapeAccount } = await import('./scraper.service.js');

function scraped(description: string, amount: number, date = '2026-01-15'): ScraperTransaction {
  return {
    type: 'normal',
    status: 'completed',
    date,
    processedDate: date,
    originalAmount: amount,
    originalCurrency: 'ILS',
    chargedAmount: amount,
    description,
  };
}

describe('One Zero scraper after statement import', () => {
  beforeEach(() => {
    testDb?.close();
    testDb = createTestDb();
    scrape.mockReset();
  });

  it('links unique and repeated-amount movements while preserving imported edits', async () => {
    const member = insertMember(testDb.db);
    const account = insertAccount(testDb.db, {
      companyId: 'oneZero',
      memberId: member.id,
      accountNumber: 'test-account',
    });
    const first = insertTransaction(testDb.db, account.id, {
      date: '2026-01-15',
      processedDate: '2026-01-15',
      chargedAmount: -123.45,
      originalAmount: -123.45,
      description: 'העברה ל/נועה דוגמה/בדיקה',
      meta: '{"oneZeroReference":"test-ref-a"}',
      category: 'transfer',
      ignored: true,
    });
    const second = insertTransaction(testDb.db, account.id, {
      date: '2026-01-15',
      processedDate: '2026-01-15',
      chargedAmount: -123.45,
      originalAmount: -123.45,
      description: 'העברה ל/תמר דוגמה/בדיקה',
      meta: '{"oneZeroReference":"test-ref-b"}',
      category: 'transfer',
      ignored: true,
    });
    const third = insertTransaction(testDb.db, account.id, {
      date: '2026-01-16',
      processedDate: '2026-01-16',
      chargedAmount: -67.89,
      originalAmount: -67.89,
      description: 'חיוב/שירות בדיקה',
      meta: '{"oneZeroReference":"test-ref-c"}',
      category: 'other',
    });
    scrape.mockResolvedValue({
      success: true,
      accounts: [
        {
          accountNumber: 'test-account',
          txns: [
            scraped('העברה לתמר דוגמה', -123.45),
            scraped('העברה לנועה דוגמה', -123.45),
            scraped('שירות בדיקה', -67.89, '2026-01-16'),
          ],
        },
      ],
    });

    const result = await scrapeAccount(account);
    expect(result.results[0]).toMatchObject({ transactionsFound: 3, transactionsNew: 0 });
    const rows = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, account.id))
      .all();
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.id === first.id)).toMatchObject({
      category: 'transfer',
      ignored: true,
      meta: first.meta,
    });
    expect(rows.find((row) => row.id === second.id)).toMatchObject({
      category: 'transfer',
      ignored: true,
      meta: second.meta,
    });
    expect(rows.find((row) => row.id === third.id)).toMatchObject({
      category: 'other',
      meta: third.meta,
    });
    expect(rows.find((row) => row.id === first.id)?.hash).toBe(
      computeLegacyTransactionHash(account.id, '2026-01-15', -123.45, 'העברה לנועה דוגמה'),
    );
    expect(rows.find((row) => row.id === second.id)?.hash).toBe(
      computeLegacyTransactionHash(account.id, '2026-01-15', -123.45, 'העברה לתמר דוגמה'),
    );
    expect(rows.find((row) => row.id === third.id)?.hash).toBe(
      computeLegacyTransactionHash(account.id, '2026-01-16', -67.89, 'שירות בדיקה'),
    );

    const repeated = await scrapeAccount(account);
    expect(repeated.results[0]).toMatchObject({ transactionsNew: 0 });
    expect(testDb.db.select().from(transactions).all()).toHaveLength(3);
  });

  it('does not merge indistinguishable same-day payments', async () => {
    const member = insertMember(testDb.db);
    const account = insertAccount(testDb.db, {
      companyId: 'oneZero',
      memberId: member.id,
      accountNumber: 'test-account',
    });
    insertTransaction(testDb.db, account.id, {
      date: '2026-01-15',
      processedDate: '2026-01-15',
      chargedAmount: -10,
      description: 'תשלום בדיקה',
      meta: '{"oneZeroReference":"test-ref-d"}',
    });
    insertTransaction(testDb.db, account.id, {
      date: '2026-01-15',
      processedDate: '2026-01-15',
      chargedAmount: -10,
      description: 'תשלום בדיקה',
      meta: '{"oneZeroReference":"test-ref-e"}',
    });
    scrape.mockResolvedValue({
      success: true,
      accounts: [{ accountNumber: 'test-account', txns: [scraped('תשלום בדיקה', -10)] }],
    });

    const result = await scrapeAccount(account);
    expect(result.results[0]).toMatchObject({ transactionsNew: 1 });
    expect(testDb.db.select().from(transactions).all()).toHaveLength(3);
  });
  it('rolls back bank rows and balances when their durable enrichment job cannot commit', async () => {
    const account = insertAccount(testDb.db, { companyId: 'oneZero', accountNumber: 'synthetic' });
    scrape.mockResolvedValue({
      success: true,
      accounts: [
        {
          accountNumber: 'synthetic',
          balance: 1234,
          txns: [scraped('Synthetic new transaction', -9)],
        },
      ],
    });
    testDb.sqlite.exec(
      "CREATE TRIGGER reject_enrichment BEFORE INSERT ON post_import_jobs BEGIN SELECT RAISE(ABORT, 'synthetic enqueue failure'); END;",
    );
    const result = await scrapeAccount(account);
    expect(result.results[0]).toMatchObject({ success: false });
    expect(testDb.db.select().from(transactions).all()).toHaveLength(0);
    expect(testDb.db.select().from(postImportJobs).all()).toHaveLength(0);
    expect(
      testDb.db.select().from(accounts).where(eq(accounts.id, account.id)).get(),
    ).toMatchObject({ balance: null, lastScrapedAt: null });
  });

  it('backfills legacy UUID rawIdentifier on unambiguous replay so a later colliding UUID is preserved', async () => {
    const account = insertAccount(testDb.db, {
      companyId: 'oneZero',
      accountNumber: 'uuid-account',
    });
    const baseTxnA: ScraperTransaction = {
      ...scraped('Bit transfer', -150, '2026-01-15'),
      identifier: 'uuid-a',
    };
    const baseTxnB: ScraperTransaction = {
      ...scraped('Bit transfer', -150, '2026-01-15'),
      identifier: 'uuid-b',
    };
    const legacyHash = computeLegacyTransactionHash(account.id, '2026-01-15', -150, 'Bit transfer');
    const legacyRow = insertTransaction(testDb.db, account.id, {
      date: '2026-01-15',
      processedDate: '2026-01-15',
      chargedAmount: -150,
      description: 'Bit transfer',
      identifier: null,
      meta: null,
      hash: legacyHash,
    });

    // Replay of legacy charge A backfills meta.rawIdentifier without duplicating it.
    scrape.mockResolvedValueOnce({
      success: true,
      accounts: [{ accountNumber: 'uuid-account', txns: [baseTxnA] }],
    });
    const replayA = await scrapeAccount(account);
    expect(replayA.results[0]).toMatchObject({ transactionsFound: 1, transactionsNew: 0 });
    expect(
      testDb.db.select().from(transactions).where(eq(transactions.id, legacyRow.id)).get()?.meta,
    ).toBe('{"rawIdentifier":"uuid-a"}');

    // Subsequent singleton scrape of colliding charge B inserts B alongside A.
    scrape.mockResolvedValueOnce({
      success: true,
      accounts: [{ accountNumber: 'uuid-account', txns: [baseTxnB] }],
    });
    const scrapeB = await scrapeAccount(account);
    expect(scrapeB.results[0]).toMatchObject({ transactionsFound: 1, transactionsNew: 1 });
    expect(testDb.db.select().from(transactions).all()).toHaveLength(2);
  });
});
