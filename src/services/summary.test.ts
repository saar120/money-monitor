import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import { insertAccount, insertTransaction } from '../__tests__/helpers/fixtures.js';
import type { CashflowDetailData } from '../shared/api/summary.js';
import { flowOf, spendingParts } from '../shared/spending.js';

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

const { getSpendingSummary, comparePeriods, getTopMerchants } = await import('./summary.js');

describe('summary service', () => {
  beforeEach(() => {
    testDb = createTestDb();
  });

  afterAll(() => {
    testDb?.close();
  });

  it('counts only completed included expenses in summary and budget progress', async () => {
    const { createBudget, getBudgetProgress } = await import('./budgets.js');
    const account = insertAccount(testDb.db);
    for (const overrides of [{}, { ignored: true }, { status: 'pending' }]) {
      insertTransaction(testDb.db, account.id, {
        date: '2025-01-05',
        processedDate: '2025-01-05',
        category: 'food',
        chargedAmount: -20,
        ...overrides,
      });
    }
    const { budget } = createBudget({ name: 'Food', amount: 100, categoryNames: ['food'] });
    expect(getBudgetProgress(budget.id, false, '2025-01-15')).toMatchObject({ spent: 20 });
    expect(getSpendingSummary({}, 'category').summary).toMatchObject([
      { totalAmount: -20, transactionCount: 1 },
    ]);
  });

  // ── getSpendingSummary ──

  describe('getSpendingSummary', () => {
    it('returns empty summary when no transactions', () => {
      const result = getSpendingSummary({}, 'category');
      expect(result.groupBy).toBe('category');
      expect(result.summary).toHaveLength(0);
    });

    it('groups by category including uncategorized null rows', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, { category: 'food', chargedAmount: -100 });
      insertTransaction(testDb.db, account.id, { category: 'food', chargedAmount: -50 });
      insertTransaction(testDb.db, account.id, { category: 'transport', chargedAmount: -30 });
      insertTransaction(testDb.db, account.id, { category: null, chargedAmount: -40 });

      const result = getSpendingSummary({}, 'category');
      expect(result.groupBy).toBe('category');
      const rows = result.summary as any[];

      const food = rows.find((s) => s.category === 'food');
      expect(food).toMatchObject({ totalAmount: -150, transactionCount: 2 });
      const uncategorized = rows.find((s) => s.category === 'uncategorized');
      expect(uncategorized).toMatchObject({ totalAmount: -40, transactionCount: 1 });
    });

    it('groups by month', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        chargedAmount: -100,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-02-15',
        processedDate: '2026-02-15',
        chargedAmount: -200,
      });

      const result = getSpendingSummary({}, 'month');
      expect(result.groupBy).toBe('month');
      expect(result.summary).toHaveLength(2);

      const jan = (result.summary as any[]).find((s) => s.month === '2026-01');
      expect(jan).toBeDefined();
      expect(jan.totalAmount).toBe(-100);
    });

    it('filters monthly history to one category', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-02-15',
        processedDate: '2026-02-15',
        category: 'food',
        chargedAmount: -80,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-02-16',
        processedDate: '2026-02-16',
        category: 'transport',
        chargedAmount: -20,
      });
      const result = getSpendingSummary({ category: 'food', expensesOnly: true }, 'month');
      expect(result.summary).toMatchObject([{ month: '2026-02', totalAmount: -80 }]);
    });

    it('nets categorized refunds while excluding income from spending categories', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, { category: 'food', chargedAmount: -100 });
      insertTransaction(testDb.db, account.id, { category: 'food', chargedAmount: 30 });
      insertTransaction(testDb.db, account.id, { category: 'income', chargedAmount: 500 });
      insertTransaction(testDb.db, account.id, { category: null, chargedAmount: 50 });
      insertTransaction(testDb.db, account.id, { category: null, chargedAmount: -20 });
      const categories = getSpendingSummary({}, 'spending-category').summary as Array<{
        category: string;
        totalAmount: number;
      }>;
      expect(categories).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ category: 'food', totalAmount: -70 }),
          expect.objectContaining({ category: 'uncategorized', totalAmount: -20 }),
        ]),
      );
      expect(categories.some((item) => item.category === 'income')).toBe(false);
      const history = getSpendingSummary({ category: 'food' }, 'spending-category-month')
        .summary as Array<{ totalAmount: number }>;
      expect(history).toMatchObject([{ totalAmount: -70 }]);
    });

    it('gives the same parts as the transactions behind it', () => {
      const account = insertAccount(testDb.db);
      const rows = [
        { category: 'food', chargedAmount: -100.1 },
        { category: 'food', chargedAmount: 30.05, chargedCurrency: '₪' },
        { category: 'food', chargedAmount: -9, ignored: true },
        { category: 'food', chargedAmount: -70, chargedCurrency: 'USD' },
        { category: 'income', chargedAmount: 500 },
        { category: null, chargedAmount: 50 },
        { category: null, chargedAmount: -20.2 },
      ].map((row) => ({ chargedCurrency: 'ILS', ignored: false, ...row }));
      for (const row of rows) insertTransaction(testDb.db, account.id, row);
      const detail = getSpendingSummary({}, 'cashflow-detail').summary as CashflowDetailData;
      expect(spendingParts(detail)).toEqual(spendingParts(flowOf(rows)));
      expect(spendingParts(detail)).toMatchObject({ spent: 120.3, refunded: 30.05 });
    });

    it('groups daily spending by effective reporting date', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-09-02',
        processedDate: '2026-09-02',
        effectiveDate: '2026-09-01',
        chargedAmount: -100,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-09-01',
        processedDate: '2026-09-01',
        chargedAmount: -50,
      });
      const result = getSpendingSummary({ expensesOnly: true }, 'day');
      expect(result.summary).toMatchObject([
        { day: '2026-09-01', totalAmount: -150, transactionCount: 2 },
      ]);
    });

    it('groups by account', () => {
      const a1 = insertAccount(testDb.db, { displayName: 'Bank A' });
      const a2 = insertAccount(testDb.db, { displayName: 'Bank B' });
      insertTransaction(testDb.db, a1.id, { chargedAmount: -100 });
      insertTransaction(testDb.db, a2.id, { chargedAmount: -200 });

      const result = getSpendingSummary({}, 'account');
      expect(result.groupBy).toBe('account');
      expect(result.summary).toHaveLength(2);

      const bankA = (result.summary as any[]).find((s) => s.displayName === 'Bank A');
      expect(bankA).toBeDefined();
      expect(bankA.totalAmount).toBe(-100);
    });

    it('groups by expense owner', () => {
      const account = insertAccount(testDb.db, { memberId: 1 });
      insertTransaction(testDb.db, account.id, {
        chargedAmount: -100,
        expenseOwnerType: 'member',
        expenseOwnerMemberId: 1,
        ownerSource: 'account',
      });
      insertTransaction(testDb.db, account.id, {
        chargedAmount: -200,
        expenseOwnerType: 'shared',
        expenseOwnerMemberId: null,
        ownerSource: 'category',
      });

      const result = getSpendingSummary({}, 'expense-owner');
      expect(result.groupBy).toBe('expense-owner');
      const rows = result.summary as any[];
      expect(rows.find((r) => r.ownerType === 'member')?.totalAmount).toBe(-100);
      expect(rows.find((r) => r.ownerType === 'shared')?.totalAmount).toBe(-200);
    });

    it('groups by cashflow showing income and expense', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        chargedAmount: 5000,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        chargedAmount: -2000,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        chargedAmount: -1000,
      });

      const result = getSpendingSummary({}, 'cashflow');
      expect(result.groupBy).toBe('cashflow');
      expect(result.summary).toHaveLength(1);

      const jan = (result.summary as any[])[0] as {
        month: string;
        income: number;
        expense: number;
      };
      expect(jan.month).toBe('2026-01');
      expect(jan.income).toBe(5000);
      expect(jan.expense).toBe(3000);
    });

    it('assigns income to the effective reporting month', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-09-01',
        processedDate: '2026-09-01',
        effectiveDate: '2026-08-31',
        category: 'salary',
        chargedAmount: 10_000,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-09-30',
        processedDate: '2026-09-30',
        category: 'salary',
        chargedAmount: 10_000,
      });

      const result = getSpendingSummary({}, 'cashflow');
      const rows = result.summary as Array<{ month: string; income: number }>;

      expect(rows.find((row) => row.month === '2026-08')?.income).toBe(10_000);
      expect(rows.find((row) => row.month === '2026-09')?.income).toBe(10_000);
    });

    it('groups by cashflow-detail with income and expenses by category', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, { category: 'salary', chargedAmount: 5000 });
      insertTransaction(testDb.db, account.id, { category: 'freelance', chargedAmount: 2000 });
      insertTransaction(testDb.db, account.id, { category: 'food', chargedAmount: -1000 });
      insertTransaction(testDb.db, account.id, { category: 'food', chargedAmount: -500 });
      insertTransaction(testDb.db, account.id, { category: 'transport', chargedAmount: -300 });

      const result = getSpendingSummary({}, 'cashflow-detail');
      expect(result.groupBy).toBe('cashflow-detail');

      const summary = result.summary as {
        income: Array<{ category: string; amount: number }>;
        expenses: Array<{ category: string; amount: number }>;
        totalIncome: number;
        totalExpenses: number;
        surplus: number;
      };

      expect(summary.income).toHaveLength(2);
      expect(summary.expenses).toHaveLength(2);

      const salary = summary.income.find((i) => i.category === 'salary');
      expect(salary).toBeDefined();
      expect(salary!.amount).toBe(5000);

      const food = summary.expenses.find((e) => e.category === 'food');
      expect(food).toBeDefined();
      expect(food!.amount).toBe(1500);

      expect(summary.totalIncome).toBe(7000);
      expect(summary.totalExpenses).toBe(1800);
      expect(summary.surplus).toBe(5200);
    });

    it('cashflow-detail returns empty object shape when no transactions', () => {
      const result = getSpendingSummary({}, 'cashflow-detail');
      expect(result.groupBy).toBe('cashflow-detail');

      const summary = result.summary as {
        income: any[];
        expenses: any[];
        totalIncome: number;
        totalExpenses: number;
        surplus: number;
      };

      expect(summary.income).toHaveLength(0);
      expect(summary.expenses).toHaveLength(0);
      expect(summary.totalIncome).toBe(0);
      expect(summary.totalExpenses).toBe(0);
      expect(summary.surplus).toBe(0);
    });

    it('cashflow-detail coalesces null categories to uncategorized', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, { category: null, chargedAmount: 1000 });
      insertTransaction(testDb.db, account.id, { category: null, chargedAmount: -500 });

      const result = getSpendingSummary({}, 'cashflow-detail');
      const summary = result.summary as {
        income: Array<{ category: string; amount: number }>;
        expenses: Array<{ category: string; amount: number }>;
      };

      expect(summary.income[0].category).toBe('uncategorized');
      expect(summary.expenses[0].category).toBe('uncategorized');
    });

    it('cashflow-detail returns empty object when accountType has no matching accounts', () => {
      const account = insertAccount(testDb.db, { accountType: 'bank' });
      insertTransaction(testDb.db, account.id, { chargedAmount: 5000 });

      const result = getSpendingSummary({ accountType: 'credit_card' }, 'cashflow-detail');
      const summary = result.summary as {
        income: any[];
        expenses: any[];
        totalIncome: number;
        totalExpenses: number;
        surplus: number;
      };

      expect(summary.income).toHaveLength(0);
      expect(summary.expenses).toHaveLength(0);
      expect(summary.surplus).toBe(0);
    });

    it('excludes ignored transactions', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        category: 'food',
        chargedAmount: -100,
        ignored: false,
      });
      insertTransaction(testDb.db, account.id, {
        category: 'food',
        chargedAmount: -50,
        ignored: true,
      });

      const result = getSpendingSummary({}, 'category');
      const food = (result.summary as any[]).find((s) => s.category === 'food');
      expect(food).toBeDefined();
      expect(food.totalAmount).toBe(-100);
      expect(food.transactionCount).toBe(1);
    });

    it('returns empty when accountType has no matching accounts', () => {
      const account = insertAccount(testDb.db, { accountType: 'bank' });
      insertTransaction(testDb.db, account.id, { chargedAmount: -100 });

      const result = getSpendingSummary({ accountType: 'credit_card' }, 'category');
      expect(result.summary).toHaveLength(0);
    });

    it('filters by date range', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        chargedAmount: -100,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-03-15',
        processedDate: '2026-03-15',
        chargedAmount: -200,
      });

      const result = getSpendingSummary(
        { startDate: '2026-01-01', endDate: '2026-01-31' },
        'category',
      );
      const total = (result.summary as any[]).reduce(
        (sum: number, s: any) => sum + s.totalAmount,
        0,
      );
      expect(total).toBe(-100);
    });
  });

  // ── comparePeriods ──

  describe('comparePeriods', () => {
    it('compares periods using reporting dates', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-09-01',
        effectiveDate: '2026-08-31',
        category: 'salary',
        chargedAmount: 10_000,
      });

      const result = comparePeriods({
        period1Start: '2026-08-01',
        period1End: '2026-08-31',
        period2Start: '2026-09-01',
        period2End: '2026-09-30',
      });

      expect(result.summary.period1.total).toBe(10_000);
      expect(result.summary.period2.total).toBe(0);
    });

    it('calculates change amounts and percentages', () => {
      const account = insertAccount(testDb.db);
      // Period 1: Jan
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        category: 'food',
        chargedAmount: -100,
      });
      // Period 2: Feb (higher spending)
      insertTransaction(testDb.db, account.id, {
        date: '2026-02-15',
        processedDate: '2026-02-15',
        category: 'food',
        chargedAmount: -150,
      });

      const result = comparePeriods({
        period1Start: '2026-01-01',
        period1End: '2026-01-31',
        period2Start: '2026-02-01',
        period2End: '2026-02-28',
      });

      expect(result.comparison).toHaveLength(1);
      const food = result.comparison[0];
      expect(food.category).toBe('food');
      expect(food.period1_total).toBe(-100);
      expect(food.period2_total).toBe(-150);
      expect(food.change_amount).toBe(-50); // -150 - (-100) = -50
      expect(food.change_percent).toBe(-50); // -50 / abs(-100) * 100 = -50%

      expect(result.summary.period1.total).toBe(-100);
      expect(result.summary.period2.total).toBe(-150);
      expect(result.summary.change_amount).toBe(-50);
    });

    it('handles categories appearing in only one period', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        category: 'food',
        chargedAmount: -100,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-02-15',
        processedDate: '2026-02-15',
        category: 'transport',
        chargedAmount: -50,
      });

      const result = comparePeriods({
        period1Start: '2026-01-01',
        period1End: '2026-01-31',
        period2Start: '2026-02-01',
        period2End: '2026-02-28',
      });

      expect(result.comparison).toHaveLength(2);
      const food = result.comparison.find((c) => c.category === 'food');
      expect(food!.period1_total).toBe(-100);
      expect(food!.period2_total).toBe(0);

      const transport = result.comparison.find((c) => c.category === 'transport');
      expect(transport!.period1_total).toBe(0);
      expect(transport!.period2_total).toBe(-50);
      // change_percent is null when period1 total is 0
      expect(transport!.change_percent).toBeNull();
    });

    it('excludes ignored transactions', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        category: 'food',
        chargedAmount: -100,
        ignored: false,
      });
      insertTransaction(testDb.db, account.id, {
        date: '2026-01-15',
        processedDate: '2026-01-15',
        category: 'food',
        chargedAmount: -50,
        ignored: true,
      });

      const result = comparePeriods({
        period1Start: '2026-01-01',
        period1End: '2026-01-31',
        period2Start: '2026-02-01',
        period2End: '2026-02-28',
      });

      expect(result.summary.period1.total).toBe(-100);
    });

    it('returns empty comparison when no transactions in either period', () => {
      const result = comparePeriods({
        period1Start: '2026-01-01',
        period1End: '2026-01-31',
        period2Start: '2026-02-01',
        period2End: '2026-02-28',
      });

      expect(result.comparison).toHaveLength(0);
      expect(result.summary.period1.total).toBe(0);
      expect(result.summary.period2.total).toBe(0);
      expect(result.summary.change_amount).toBe(0);
      expect(result.summary.change_percent).toBeNull();
    });
  });

  // ── getTopMerchants ──

  describe('getTopMerchants', () => {
    it('filters merchants using reporting dates and reports period bounds', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        description: 'Moved Merchant',
        chargedAmount: -100,
        date: '2026-09-01',
        effectiveDate: '2026-08-31',
        status: 'completed',
      });
      insertTransaction(testDb.db, account.id, {
        description: 'Later Merchant',
        chargedAmount: -200,
        date: '2026-10-15',
        processedDate: '2026-10-15',
        status: 'completed',
      });

      const august = getTopMerchants({ startDate: '2026-08-01', endDate: '2026-08-31' });
      const september = getTopMerchants({ startDate: '2026-09-01', endDate: '2026-09-30' });

      expect(august.period).toEqual({ start_date: '2026-08-01', end_date: '2026-08-31' });
      expect(august.top_merchants).toHaveLength(1);
      expect(august.top_merchants[0].last_transaction_date).toBe('2026-08-31');
      expect(september.top_merchants).toHaveLength(0);
    });

    it('ranks merchants by total amount (descending)', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        description: 'Supermarket A',
        chargedAmount: -200,
        status: 'completed',
      });
      insertTransaction(testDb.db, account.id, {
        description: 'Supermarket A',
        chargedAmount: -100,
        status: 'completed',
      });
      insertTransaction(testDb.db, account.id, {
        description: 'Gas Station B',
        chargedAmount: -50,
        status: 'completed',
      });

      const result = getTopMerchants({});
      expect(result.period).toBe('all_time');
      // Sort is b.total_amount - a.total_amount (descending), so -50 > -300 means Gas Station first
      expect(result.top_merchants.map((m) => m.merchant)).toEqual([
        'Gas Station B',
        'Supermarket A',
      ]);
      expect(result.top_merchants[0]).toMatchObject({ total_amount: -50, transaction_count: 1 });
      expect(result.top_merchants[1]).toMatchObject({ total_amount: -300, transaction_count: 2 });
    });

    it('normalizes descriptions (strips trailing numbers)', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        description: 'Coffee Shop 12345',
        chargedAmount: -20,
        status: 'completed',
      });
      insertTransaction(testDb.db, account.id, {
        description: 'Coffee Shop 67890',
        chargedAmount: -25,
        status: 'completed',
      });

      const result = getTopMerchants({});
      const coffee = result.top_merchants.find((m) => m.merchant === 'Coffee Shop');
      expect(coffee).toBeDefined();
      expect(coffee!.transaction_count).toBe(2);
    });

    it('respects limit parameter', () => {
      const account = insertAccount(testDb.db);
      for (let i = 0; i < 5; i++) {
        insertTransaction(testDb.db, account.id, {
          description: `Store ${i}`,
          chargedAmount: -(i + 1) * 10,
          status: 'completed',
        });
      }

      const result = getTopMerchants({ limit: 3 });
      expect(result.top_merchants).toHaveLength(3);
    });

    it('excludes ignored transactions', () => {
      const account = insertAccount(testDb.db);
      insertTransaction(testDb.db, account.id, {
        description: 'Store A',
        chargedAmount: -100,
        status: 'completed',
        ignored: false,
      });
      insertTransaction(testDb.db, account.id, {
        description: 'Store B',
        chargedAmount: -200,
        status: 'completed',
        ignored: true,
      });

      const result = getTopMerchants({});
      const storeB = result.top_merchants.find((m) => m.merchant === 'Store B');
      expect(storeB).toBeUndefined();
    });

    it('sorts by count when specified', () => {
      const account = insertAccount(testDb.db);
      // Store A: 1 tx, high amount
      insertTransaction(testDb.db, account.id, {
        description: 'Store A',
        chargedAmount: -500,
        status: 'completed',
      });
      // Store B: 3 tx, lower total
      for (let i = 0; i < 3; i++) {
        insertTransaction(testDb.db, account.id, {
          description: 'Store B',
          chargedAmount: -10,
          status: 'completed',
        });
      }

      const result = getTopMerchants({ sortBy: 'count' });
      expect(result.top_merchants[0].merchant).toBe('Store B');
    });
  });
});
