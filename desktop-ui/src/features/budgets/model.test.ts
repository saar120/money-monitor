import { it, expect } from 'vitest';
import type { BudgetProgress } from '@/api/budgets';
import { summary, steps, available, rowSize } from './model';

function item(
  amount: number,
  spent: number,
  period: 'monthly' | 'yearly' = 'monthly',
): BudgetProgress {
  return {
    budget: {
      id: 1,
      amount,
      name: 'Kids',
      period,
      isActive: true,
      categoryNames: ['kids'],
      createdAt: '',
      color: null,
      alertEnabled: true,
      alertThreshold: 80,
    },
    spent,
    remaining: amount - spent,
    percentage: (spent / amount) * 100,
    isAlertTriggered: spent >= amount * 0.8,
    isOverBudget: spent > amount,
    period: { startDate: '2024-01-01', endDate: '2024-02-29' },
  };
}
it('keeps signed balances separate by period and counts leap day', () => {
  const items = [item(100, 125), item(200, 100.01), item(500, 520.12, 'yearly')];
  expect(summary(items, '2024-02', '2024-02-29')).toMatchObject({
    both: true,
    left: 74.99,
    pace: 1,
    attention: 1,
  });
  expect(summary(items, '2024-02', '2024-02-29', 'yearly')).toMatchObject({
    left: -20.12,
    pace: 60 / 366,
    planned: 500,
  });
  expect(summary(items.slice(2), '2024-01', '2024-02-29')).toMatchObject({
    yearly: true,
    both: false,
    pace: null,
  });
});
it('leaves the amount spent and a positive limit', () => {
  expect(steps(item(100, 0))).toBe(90);
  expect(steps(item(100, 50))).toBe(50);
  expect(steps(item(100, 50.01))).toBe(40);
  expect(available(item(100, 100.1))).toBe(0);
  expect(available(item(100, 99.99))).toBe(0.01);
});
it('balances rows with room for the gaps', () => {
  expect(rowSize(14, 1086)).toBe(14);
  expect(rowSize(14, 1085)).toBe(7);
  expect(rowSize(1, 1000)).toBe(1);
  expect(rowSize(200, 780)).toBe(10);
});
