import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import { createTestServer, authHeaders, type TestServer } from '../__tests__/helpers/server.js';
import { budgets } from '../db/schema.js';
import type { BudgetTransferResponse } from '../shared/api/budgets.js';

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

function insertBudget(overrides: Partial<typeof budgets.$inferInsert> = {}) {
  return testDb.db
    .insert(budgets)
    .values({
      name: 'Groceries',
      amount: 1000,
      period: 'monthly',
      categoryNames: '["groceries"]',
      ...overrides,
    })
    .returning()
    .get();
}

describe('budgets routes', () => {
  let server: TestServer;

  beforeEach(async () => {
    testDb = createTestDb();
    server = await createTestServer(testDb);
  });

  afterEach(async () => {
    await server?.close();
  });

  describe('POST /api/budgets/transfer', () => {
    it('moves amount between active budgets of the same period and supports reverse undo', async () => {
      const from = insertBudget({ name: 'Groceries', amount: 1000.1 });
      const to = insertBudget({ name: 'Dining', amount: 500.2, categoryNames: '["restaurants"]' });

      const res = await server.inject({
        method: 'POST',
        url: '/api/budgets/transfer',
        headers: authHeaders(),
        payload: {
          fromId: from.id,
          toId: to.id,
          amount: 150.35,
          fromAmount: 1000.1,
          toAmount: 500.2,
        },
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body) as BudgetTransferResponse;
      expect(body.from.id).toBe(from.id);
      expect(body.from.amount).toBe(849.75);
      expect(body.to.id).toBe(to.id);
      expect(body.to.amount).toBe(650.55);

      const undoRes = await server.inject({
        method: 'POST',
        url: '/api/budgets/transfer',
        headers: authHeaders(),
        payload: {
          fromId: to.id,
          toId: from.id,
          amount: 150.35,
          fromAmount: 650.55,
          toAmount: 849.75,
        },
      });
      expect(undoRes.statusCode).toBe(200);
      const undone = JSON.parse(undoRes.body) as BudgetTransferResponse;
      expect(undone.from.amount).toBe(500.2);
      expect(undone.to.amount).toBe(1000.1);
    });

    it('returns 409 when either shown limit is stale without changing either budget', async () => {
      const from = insertBudget({ name: 'Groceries', amount: 1000 });
      const to = insertBudget({ name: 'Dining', amount: 500 });

      const staleFrom = await server.inject({
        method: 'POST',
        url: '/api/budgets/transfer',
        headers: authHeaders(),
        payload: {
          fromId: from.id,
          toId: to.id,
          amount: 100,
          fromAmount: 900,
          toAmount: 500,
        },
      });
      expect(staleFrom.statusCode).toBe(409);

      const staleTo = await server.inject({
        method: 'POST',
        url: '/api/budgets/transfer',
        headers: authHeaders(),
        payload: {
          fromId: from.id,
          toId: to.id,
          amount: 100,
          fromAmount: 1000,
          toAmount: 600,
        },
      });
      expect(staleTo.statusCode).toBe(409);

      expect(testDb.db.select().from(budgets).where(eq(budgets.id, from.id)).get()?.amount).toBe(
        1000,
      );
      expect(testDb.db.select().from(budgets).where(eq(budgets.id, to.id)).get()?.amount).toBe(500);
    });

    it('rejects invalid transfers with 400 and missing budgets with 404', async () => {
      const monthly = insertBudget({ name: 'Groceries', amount: 500, period: 'monthly' });
      const monthly2 = insertBudget({ name: 'Dining', amount: 300, period: 'monthly' });
      const yearly = insertBudget({ name: 'Insurance', amount: 6000, period: 'yearly' });
      const inactive = insertBudget({ name: 'Old', amount: 400, isActive: false });

      const invalidPayloads: Array<{ label: string; payload: Record<string, number> }> = [
        {
          label: 'equal ids',
          payload: {
            fromId: monthly.id,
            toId: monthly.id,
            amount: 50,
            fromAmount: 500,
            toAmount: 500,
          },
        },
        {
          label: 'different periods',
          payload: {
            fromId: monthly.id,
            toId: yearly.id,
            amount: 50,
            fromAmount: 500,
            toAmount: 6000,
          },
        },
        {
          label: 'inactive target',
          payload: {
            fromId: monthly.id,
            toId: inactive.id,
            amount: 50,
            fromAmount: 500,
            toAmount: 400,
          },
        },
        {
          label: 'inactive source',
          payload: {
            fromId: inactive.id,
            toId: monthly.id,
            amount: 50,
            fromAmount: 400,
            toAmount: 500,
          },
        },
        {
          label: 'zero amount',
          payload: {
            fromId: monthly.id,
            toId: monthly2.id,
            amount: 0,
            fromAmount: 500,
            toAmount: 300,
          },
        },
        {
          label: 'negative amount',
          payload: {
            fromId: monthly.id,
            toId: monthly2.id,
            amount: -10,
            fromAmount: 500,
            toAmount: 300,
          },
        },
        {
          label: 'more than two decimals',
          payload: {
            fromId: monthly.id,
            toId: monthly2.id,
            amount: 10.123,
            fromAmount: 500,
            toAmount: 300,
          },
        },
        {
          label: 'source reaches zero',
          payload: {
            fromId: monthly.id,
            toId: monthly2.id,
            amount: 500,
            fromAmount: 500,
            toAmount: 300,
          },
        },
        {
          label: 'source goes negative',
          payload: {
            fromId: monthly.id,
            toId: monthly2.id,
            amount: 600,
            fromAmount: 500,
            toAmount: 300,
          },
        },
      ];

      for (const { label, payload } of invalidPayloads) {
        const res = await server.inject({
          method: 'POST',
          url: '/api/budgets/transfer',
          headers: authHeaders(),
          payload,
        });
        expect(res.statusCode, label).toBe(400);
      }

      const missingRes = await server.inject({
        method: 'POST',
        url: '/api/budgets/transfer',
        headers: authHeaders(),
        payload: {
          fromId: monthly.id,
          toId: 999999,
          amount: 50,
          fromAmount: 500,
          toAmount: 300,
        },
      });
      expect(missingRes.statusCode).toBe(404);
    });

    it('rolls back both updates when the second write fails', async () => {
      const from = insertBudget({ name: 'Groceries', amount: 1000 });
      const to = insertBudget({ name: 'Dining', amount: 500 });

      testDb.sqlite.exec(`
        CREATE TRIGGER fail_second_budget_update
        BEFORE UPDATE ON budgets
        WHEN NEW.id = ${to.id}
        BEGIN
          SELECT RAISE(ABORT, 'simulated failure on second write');
        END;
      `);

      const res = await server.inject({
        method: 'POST',
        url: '/api/budgets/transfer',
        headers: authHeaders(),
        payload: {
          fromId: from.id,
          toId: to.id,
          amount: 200,
          fromAmount: 1000,
          toAmount: 500,
        },
      });
      expect(res.statusCode).toBe(500);

      expect(testDb.db.select().from(budgets).where(eq(budgets.id, from.id)).get()?.amount).toBe(
        1000,
      );
      expect(testDb.db.select().from(budgets).where(eq(budgets.id, to.id)).get()?.amount).toBe(500);
    });
  });
});
