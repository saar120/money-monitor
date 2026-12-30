import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import { createTestServer, authHeaders, type TestServer } from '../__tests__/helpers/server.js';
import { accountBalanceHistory, accounts, transactions } from '../db/schema.js';
import { insertAccount, insertTransaction } from '../__tests__/helpers/fixtures.js';
import { seedDemoData } from '../db/demo-seed.js';
import type { AccountBalanceHistoryResponse, AccountsResponse } from '../shared/api/accounts.js';

let testDb: TestDb;

vi.mock('../db/connection.js', () => ({
  get db() {
    return testDb.db;
  },
  get sqlite() {
    return testDb.sqlite;
  },
  isDemoMode: () => false,
  closeAll: () => {},
}));

vi.mock('../scraper/credential-store.js', () => ({
  setCredentials: vi.fn(),
  deleteCredentials: vi.fn(),
}));

vi.mock('../scraper/scraper.service.js', () => ({
  MANUAL_LOGIN_COMPANIES: new Set(),
  startScraping: vi.fn(),
}));

describe('accounts routes', () => {
  let server: TestServer;

  beforeEach(async () => {
    vi.useRealTimers();
    testDb = createTestDb();
    server = await createTestServer(testDb);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await server?.close();
  });

  describe('GET /api/accounts nextCharge', () => {
    it('computes nearest upcoming shekel charge less refunds for cards and null for banks', async () => {
      vi.useFakeTimers();
      // 2026-06-15 10:00 Israel time (UTC+3 in summer)
      vi.setSystemTime(new Date('2026-06-15T07:00:00.000Z'));

      const bank = insertAccount(testDb.db, {
        displayName: 'Checking',
        accountType: 'bank',
        companyId: 'hapoalim',
      });
      const cardA = insertAccount(testDb.db, {
        displayName: 'Isracard',
        accountType: 'credit_card',
        companyId: 'isracard',
      });
      const cardB = insertAccount(testDb.db, {
        displayName: 'Max',
        accountType: 'credit_card',
        companyId: 'max',
      });

      // Bank future transaction must still yield null
      insertTransaction(testDb.db, bank.id, {
        date: '2026-06-14',
        processedDate: '2026-07-02',
        chargedAmount: -500,
        chargedCurrency: 'ILS',
      });

      // Card A: past and today are excluded; ignored & USD on an earlier future date are excluded;
      // nearest valid date sums charges less refunds (including float precision and legacy ₪ currency)
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-05-10',
        processedDate: '2026-06-02',
        chargedAmount: -200,
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-01',
        processedDate: '2026-06-15',
        chargedAmount: -300,
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-12',
        processedDate: '2026-06-20',
        chargedAmount: -999,
        ignored: true,
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-12',
        processedDate: '2026-06-20',
        chargedAmount: -50,
        chargedCurrency: 'USD',
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-10',
        processedDate: '2026-07-02',
        chargedAmount: -100.1,
        chargedCurrency: 'ILS',
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-11',
        processedDate: '2026-07-02',
        chargedAmount: -50.2,
        chargedCurrency: '₪',
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-12',
        processedDate: '2026-07-02',
        chargedAmount: 20.05,
        chargedCurrency: 'ILS',
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-12',
        processedDate: '2026-07-02',
        chargedAmount: -80,
        chargedCurrency: 'USD',
      });
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-12',
        processedDate: '2026-07-02',
        chargedAmount: -75,
        ignored: true,
      });
      // Later billing cycle must not be mixed into nearest date
      insertTransaction(testDb.db, cardA.id, {
        date: '2026-06-15',
        processedDate: '2026-08-02',
        chargedAmount: -400,
      });

      // Card B has no future charges
      insertTransaction(testDb.db, cardB.id, {
        date: '2026-05-10',
        processedDate: '2026-06-10',
        chargedAmount: -120,
      });

      const res = await server.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: authHeaders(),
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body) as AccountsResponse;
      const byId = new Map(body.accounts.map((a) => [a.id, a]));

      expect(byId.get(bank.id)?.nextCharge).toBeNull();
      expect(byId.get(cardA.id)?.nextCharge).toEqual({
        date: '2026-07-02',
        amount: 130.25,
      });
      expect(byId.get(cardB.id)?.nextCharge).toBeNull();
    });

    it('uses Israel timezone when deciding whether processedDate is after today', async () => {
      vi.useFakeTimers();
      // 2026-06-15 22:30 UTC is already 2026-06-16 01:30 in Israel (UTC+3)
      vi.setSystemTime(new Date('2026-06-15T22:30:00.000Z'));

      const card = insertAccount(testDb.db, {
        displayName: 'Isracard',
        accountType: 'credit_card',
        companyId: 'isracard',
      });
      insertTransaction(testDb.db, card.id, {
        date: '2026-06-01',
        processedDate: '2026-06-16',
        chargedAmount: -100,
      });
      insertTransaction(testDb.db, card.id, {
        date: '2026-06-10',
        processedDate: '2026-06-17',
        chargedAmount: -45.5,
      });

      const res = await server.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: authHeaders(),
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body) as AccountsResponse;
      expect(body.accounts[0]?.nextCharge).toEqual({ date: '2026-06-17', amount: 45.5 });
    });

    it('demo seed populates upcoming card processedDate on the 2nd and 10th of next month', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-15T09:00:00.000Z'));

      seedDemoData(testDb.db, testDb.sqlite);

      const res = await server.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: authHeaders(),
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body) as AccountsResponse;
      const banks = body.accounts.filter((a) => a.accountType === 'bank');
      const cards = body.accounts.filter((a) => a.accountType === 'credit_card');

      expect(banks.every((b) => b.nextCharge === null)).toBe(true);
      expect(cards).toHaveLength(2);
      expect(cards[0]?.nextCharge?.date).toBe('2026-07-02');
      expect(cards[0]?.nextCharge?.amount).toBeGreaterThan(0);
      expect(cards[1]?.nextCharge?.date).toBe('2026-07-10');
      expect(cards[1]?.nextCharge?.amount).toBeGreaterThan(0);
    });
  });

  describe('GET /api/accounts/:id/balance-history', () => {
    it('returns recorded days oldest first and the latest point strictly before from', async () => {
      const bank = insertAccount(testDb.db, { displayName: 'Checking', accountType: 'bank' });
      const other = insertAccount(testDb.db, { displayName: 'Other', accountType: 'bank' });

      testDb.db
        .insert(accountBalanceHistory)
        .values([
          { accountId: bank.id, date: '2026-01-05', balance: 1000.004 },
          { accountId: bank.id, date: '2026-01-20', balance: 1200.556 },
          { accountId: bank.id, date: '2026-02-01', balance: 1500 },
          { accountId: bank.id, date: '2026-02-18', balance: 1425.25 },
          { accountId: bank.id, date: '2026-03-05', balance: 1800 },
          { accountId: other.id, date: '2026-02-10', balance: 99999 },
        ])
        .run();

      // Stretch with a prior record
      const mid = await server.inject({
        method: 'GET',
        url: `/api/accounts/${bank.id}/balance-history?from=2026-02-01&to=2026-02-28`,
        headers: authHeaders(),
      });
      expect(mid.statusCode).toBe(200);
      expect(JSON.parse(mid.body) as AccountBalanceHistoryResponse).toEqual({
        before: { date: '2026-01-20', balance: 1200.56 },
        points: [
          { date: '2026-02-01', balance: 1500 },
          { date: '2026-02-18', balance: 1425.25 },
        ],
      });

      // Stretch starting before or on the first record: no carried value
      const early = await server.inject({
        method: 'GET',
        url: `/api/accounts/${bank.id}/balance-history?from=2026-01-05&to=2026-01-31`,
        headers: authHeaders(),
      });
      expect(early.statusCode).toBe(200);
      expect(JSON.parse(early.body) as AccountBalanceHistoryResponse).toEqual({
        before: null,
        points: [
          { date: '2026-01-05', balance: 1000 },
          { date: '2026-01-20', balance: 1200.56 },
        ],
      });

      // Stretch after all records: nothing invented, before carries the last known record
      const late = await server.inject({
        method: 'GET',
        url: `/api/accounts/${bank.id}/balance-history?from=2026-04-01&to=2026-05-01`,
        headers: authHeaders(),
      });
      expect(late.statusCode).toBe(200);
      expect(JSON.parse(late.body) as AccountBalanceHistoryResponse).toEqual({
        before: { date: '2026-03-05', balance: 1800 },
        points: [],
      });

      // Open stretch (empty query params)
      const open = await server.inject({
        method: 'GET',
        url: `/api/accounts/${bank.id}/balance-history?from=&to=`,
        headers: authHeaders(),
      });
      expect(open.statusCode).toBe(200);
      const openBody = JSON.parse(open.body) as AccountBalanceHistoryResponse;
      expect(openBody.before).toBeNull();
      expect(openBody.points.map((p) => p.date)).toEqual([
        '2026-01-05',
        '2026-01-20',
        '2026-02-01',
        '2026-02-18',
        '2026-03-05',
      ]);
    });

    it('returns empty history for an account with no records and validates errors', async () => {
      const emptyAccount = insertAccount(testDb.db, { displayName: 'Fresh', accountType: 'bank' });

      const empty = await server.inject({
        method: 'GET',
        url: `/api/accounts/${emptyAccount.id}/balance-history?from=2026-01-01&to=2026-03-01`,
        headers: authHeaders(),
      });
      expect(empty.statusCode).toBe(200);
      expect(JSON.parse(empty.body)).toEqual({ before: null, points: [] });

      const missing = await server.inject({
        method: 'GET',
        url: '/api/accounts/99999/balance-history?from=2026-01-01&to=2026-03-01',
        headers: authHeaders(),
      });
      expect(missing.statusCode).toBe(404);

      const reversed = await server.inject({
        method: 'GET',
        url: `/api/accounts/${emptyAccount.id}/balance-history?from=2026-03-01&to=2026-01-01`,
        headers: authHeaders(),
      });
      expect(reversed.statusCode).toBe(400);

      const badDate = await server.inject({
        method: 'GET',
        url: `/api/accounts/${emptyAccount.id}/balance-history?from=not-a-date`,
        headers: authHeaders(),
      });
      expect(badDate.statusCode).toBe(400);
    });
  });

  describe('DELETE /api/accounts/:id', () => {
    it('removes a synced bank with its history and leaves other accounts alone', async () => {
      const bank = insertAccount(testDb.db, { displayName: 'Checking', accountType: 'bank' });
      const other = insertAccount(testDb.db, { displayName: 'Other', accountType: 'bank' });
      for (const account of [bank, other]) {
        insertTransaction(testDb.db, account.id);
        testDb.db
          .insert(accountBalanceHistory)
          .values({ accountId: account.id, date: '2026-02-01', balance: 1500 })
          .run();
      }
      const remove = (query: string) =>
        server.inject({
          method: 'DELETE',
          url: `/api/accounts/${bank.id}${query}`,
          headers: authHeaders(),
        });

      expect((await remove('')).statusCode).toBe(409);
      expect(testDb.db.select().from(transactions).all()).toHaveLength(2);

      expect((await remove('?deleteTransactions=true')).statusCode).toBe(200);
      expect(testDb.db.select().from(accounts).all()).toMatchObject([{ id: other.id }]);
      expect(testDb.db.select().from(transactions).all()).toMatchObject([{ accountId: other.id }]);
      expect(testDb.db.select().from(accountBalanceHistory).all()).toMatchObject([
        { accountId: other.id },
      ]);
    });
  });
});
