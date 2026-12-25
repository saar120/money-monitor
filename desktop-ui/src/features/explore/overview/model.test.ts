import { describe, expect, it } from 'vitest';
import { computeExploreOverview } from './model';

describe('computeExploreOverview', () => {
  it('computes shares adding cleanly, net received rows, largest change, and 6 chronological months', () => {
    const model = computeExploreOverview({
      month: '2026-09',
      today: '2026-09-15',
      cashflow: [{ month: '2026-09', income: 10000, expense: 3000 }],
      prevCashflow: [{ month: '2026-08', income: 10000, expense: 2460 }],
      currentCategories: [
        { category: 'groceries', totalAmount: -2000, transactionCount: 8 },
        { category: 'shopping', totalAmount: -1000, transactionCount: 3 },
        { category: 'utilities', totalAmount: 150, transactionCount: 1 },
        { category: 'income', totalAmount: 10000, transactionCount: 1 },
      ],
      prevCategories: [
        { category: 'groceries', totalAmount: -1950, transactionCount: 7 },
        { category: 'shopping', totalAmount: -460, transactionCount: 2 },
      ],
      monthlyHistory: [
        { month: '2026-09', totalAmount: -3000, transactionCount: 12 },
        { month: '2026-08', totalAmount: -2460, transactionCount: 10 },
        { month: '2026-07', totalAmount: -2800, transactionCount: 11 },
        { month: '2026-06', totalAmount: -2100, transactionCount: 9 },
        { month: '2026-05', totalAmount: -3200, transactionCount: 14 },
        { month: '2026-04', totalAmount: -2600, transactionCount: 10 },
        { month: '2026-03', totalAmount: -2000, transactionCount: 8 },
      ],
      categories: [
        {
          id: 1,
          name: 'groceries',
          label: 'Groceries',
          color: '#22b573',
          rules: null,
          ignoredFromStats: false,
          defaultOwnerType: 'shared',
          defaultOwnerMemberId: null,
          createdAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 2,
          name: 'shopping',
          label: 'Shopping',
          color: '#f2528d',
          rules: null,
          ignoredFromStats: false,
          defaultOwnerType: 'shared',
          defaultOwnerMemberId: null,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      uncategorizedLabel: 'Uncategorized',
    });

    expect(model.spent).toBe(3000);
    expect(model.comparison).toEqual({ kind: 'more', delta: 540 });
    expect(model.largestChange).toMatchObject({ id: 'shopping', label: 'Shopping', change: 540 });

    // Shares of spending categories (2000 + 1000 = 3000) -> 67% and 33%
    expect(model.spendingCategories.map((c) => c.share)).toEqual([67, 33]);
    // Net received row has no share and is marked isNetReceived
    const refundRow = model.categories.find((c) => c.id === 'utilities');
    expect(refundRow?.isNetReceived).toBe(true);
    expect(refundRow?.share).toBe(0);

    // 6 latest months ordered oldest -> newest
    expect(model.recentMonths.map((m) => m.month)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
    ]);
  });
});
