import { it, expect } from 'vitest';
import { completedShekel, netSpent, stacks, totals } from './model';
import { computeExploreOverview } from './overview/model';

it('reconciles a column and its category list with gross spending including the refunded part', () => {
  const model = computeExploreOverview({
    month: '2026-09',
    today: '2026-09-15',
    categories: [],
    monthlyHistory: [],
    uncategorizedLabel: 'Uncategorized',
    prevFlow: undefined,
    flow: {
      income: [
        { category: 'food', amount: 3.45 },
        { category: 'books', amount: 8 },
      ],
      expenses: [
        { category: 'food', amount: 10 },
        { category: 'books', amount: 5 },
      ],
      totalExpenses: 15,
      totalIncome: 11.45,
      surplus: -3.55,
    },
  });
  const series = stacks([model], 'Refunded');
  expect(series.map((row) => [row.label, row.values[0]])).toEqual([
    ['food', 6.55],
    ['Refunded', 8.45],
  ]);
  expect(series.reduce((sum, row) => sum + (row.values[0] ?? 0), 0)).toBe(model.spent);
});
it('counts refunds in category and merchant totals even when they exceed charges', () => {
  expect(netSpent([-12.23, 0.1, 15.45].map((chargedAmount) => ({ chargedAmount })))).toBe(-3.32);
});
it('balances monthly and period cash flow to the agora', () => {
  const months = [
    { income: 100.1, spent: 87.08 },
    { income: 0.2, spent: 15.25 },
  ];
  expect(totals(months.slice(0, 1)).left).toBe(13.02);
  expect(totals(months)).toMatchObject({ income: 100.3, spent: 102.33, left: -2.03 });
});

it('counts only completed shekel rows in category and merchant details', () => {
  const rows = [
    { status: 'completed', chargedCurrency: 'ILS', chargedAmount: -50 },
    { status: 'completed', chargedCurrency: 'USD', chargedAmount: -100 },
    { status: 'pending', chargedCurrency: 'ILS', chargedAmount: -200 },
  ].filter(completedShekel);
  expect(rows).toHaveLength(1);
  expect(netSpent(rows)).toBe(50);
});
