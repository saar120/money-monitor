import { describe, expect, it } from 'vitest';
import { computeExploreOverview } from './model';

describe('computeExploreOverview', () => {
  it('adds up to its headline with refunds, and finds the largest change and the last six months', () => {
    const model = computeExploreOverview({
      month: '2026-09',
      today: '2026-09-15',
      flow: {
        income: [
          { category: 'income', amount: 10000 },
          { category: 'utilities', amount: 150 },
          { category: 'shopping', amount: 60 },
        ],
        expenses: [
          { category: 'groceries', amount: 2000 },
          { category: 'shopping', amount: 1060 },
        ],
        totalIncome: 10210,
        totalExpenses: 3060,
        surplus: 7150,
      },
      prevFlow: {
        income: [],
        expenses: [
          { category: 'groceries', amount: 1950 },
          { category: 'shopping', amount: 460 },
        ],
        totalIncome: 0,
        totalExpenses: 2410,
        surplus: -2410,
      },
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

    expect(model.spent).toBe(3060);
    expect(model.comparison).toEqual({
      kind: 'more',
      delta: 650,
      prevMonth: '2026-08',
      samePoint: true,
    });
    expect(model.largestChange).toMatchObject({ id: 'shopping', label: 'Shopping', change: 540 });
    expect(model.categories.map(({ id, amount, share }) => [id, amount, share])).toEqual([
      ['groceries', 2000, 65],
      ['shopping', 1000, 33],
      ['utilities', -150, 0],
    ]);

    // The tiles are the categories with spending and what was refunded: together, the headline.
    expect(model.refunded).toBe(60);
    const tiles = model.categories.filter(({ amount }) => amount > 0);
    expect(tiles.reduce((sum, { amount }) => sum + amount, model.refunded)).toBe(model.spent);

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
