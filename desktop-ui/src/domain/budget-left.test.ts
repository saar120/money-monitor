import { describe, expect, it } from 'vitest';
import type { BudgetProgress } from '@/api/budgets';
import { monthlyBudgetsLeft } from './budget-left';

function makeProgress(
  overrides: Partial<BudgetProgress['budget']> & { spent: number },
): BudgetProgress {
  const { spent, ...budgetOverrides } = overrides;
  const amount = budgetOverrides.amount ?? 1000;
  const remaining = Math.round((amount - spent) * 100) / 100;
  return {
    budget: {
      id: 1,
      name: 'Groceries',
      amount,
      period: 'monthly',
      categoryNames: ['groceries'],
      alertThreshold: 80,
      alertEnabled: true,
      color: '#22b573',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
      ...budgetOverrides,
    },
    spent,
    remaining,
    percentage: amount > 0 ? Math.round((spent / amount) * 10000) / 100 : 0,
    isOverBudget: spent > amount,
    isAlertTriggered: spent / amount >= 0.8,
    period: { startDate: '2026-12-01', endDate: '2026-12-17' },
  };
}

describe('monthlyBudgetsLeft', () => {
  it('sums active monthly budgets and excludes yearly and inactive ones', () => {
    const result = monthlyBudgetsLeft(
      [
        makeProgress({ id: 1, amount: 10000, spent: 7451.04 }),
        makeProgress({ id: 2, amount: 5500, spent: 4500 }),
        makeProgress({ id: 3, period: 'yearly', amount: 12000, spent: 2000 }),
        makeProgress({ id: 4, isActive: false, amount: 3000, spent: 100 }),
      ],
      '2026-12',
      '2026-12-17',
    );

    expect(result.hasBudgets).toBe(true);
    expect(result.budgets).toHaveLength(2);
    expect(result.planned).toBe(15500);
    expect(result.spent).toBe(11951.04);
    expect(result.left).toBe(3548.96);
    expect(result.isOver).toBe(false);
    expect(result.daysRemaining).toBe(14);
    // 3548.96 / 14 = 253.497... floored to 253
    expect(result.perDay).toBe(253);
    expect(result.lastDate).toBe('2026-12-31');
  });

  it('omits perDay on the last day of the month', () => {
    const result = monthlyBudgetsLeft(
      [makeProgress({ amount: 1000, spent: 400 })],
      '2026-12',
      '2026-12-31',
    );
    expect(result.left).toBe(600);
    expect(result.daysRemaining).toBe(0);
    expect(result.perDay).toBeNull();
  });

  it('returns negative left and isOver when spending exceeds limits, with no perDay', () => {
    const result = monthlyBudgetsLeft(
      [
        makeProgress({ id: 1, amount: 1000, spent: 1350.25 }),
        makeProgress({ id: 2, amount: 500, spent: 400 }),
      ],
      '2026-12',
      '2026-12-17',
    );
    expect(result.left).toBe(-250.25);
    expect(result.isOver).toBe(true);
    expect(result.perDay).toBeNull();
  });

  it('returns null perDay when exactly zero is left', () => {
    const result = monthlyBudgetsLeft(
      [makeProgress({ amount: 1000, spent: 1000 })],
      '2026-12',
      '2026-12-10',
    );
    expect(result.left).toBe(0);
    expect(result.isOver).toBe(false);
    expect(result.perDay).toBeNull();
  });

  it('uses full month length for a coming month and zero days for a past month', () => {
    const future = monthlyBudgetsLeft(
      [makeProgress({ amount: 3100, spent: 0 })],
      '2027-01',
      '2026-12-17',
    );
    expect(future.daysRemaining).toBe(31);
    expect(future.perDay).toBe(100);

    const past = monthlyBudgetsLeft(
      [makeProgress({ amount: 3100, spent: 1000 })],
      '2026-11',
      '2026-12-17',
    );
    expect(past.daysRemaining).toBe(0);
    expect(past.perDay).toBeNull();
  });

  it('returns hasBudgets false when only yearly budgets exist', () => {
    const result = monthlyBudgetsLeft(
      [makeProgress({ period: 'yearly', amount: 12000, spent: 1000 })],
      '2026-12',
      '2026-12-17',
    );
    expect(result.hasBudgets).toBe(false);
    expect(result.left).toBe(0);
    expect(result.perDay).toBeNull();
  });

  it('supports overriding asOfDay for rewind', () => {
    const result = monthlyBudgetsLeft(
      [makeProgress({ amount: 3100, spent: 1100 })],
      '2026-12',
      '2026-12-17',
      11,
    );
    expect(result.daysRemaining).toBe(20);
    expect(result.perDay).toBe(100);
  });
});
