import { describe, expect, it } from 'vitest';
import type { BudgetProgress } from '@/api/budgets';
import type { RecurringPayment } from '@/api/recurring';
import { subscriptionDateLabel, computeBudgetSign, computeSubscriptionSign } from './live-signs';

it('uses a weekday through day six and a date on day seven', () => {
  expect(subscriptionDateLabel('2026-12-23', 'en', '2026-12-17')).toBe('Wed');
  expect(subscriptionDateLabel('2026-12-24', 'en', '2026-12-17')).toBe('Dec 24');
});

function budgetItem(overrides: {
  id: number;
  amount: number;
  spent: number;
  period?: 'monthly' | 'yearly';
  isActive?: boolean;
  isAlertTriggered?: boolean;
  isOverBudget?: boolean;
}): BudgetProgress {
  const period = overrides.period ?? 'monthly';
  const remaining = overrides.amount - overrides.spent;
  const percentage = overrides.amount > 0 ? (overrides.spent / overrides.amount) * 100 : 0;
  return {
    budget: {
      id: overrides.id,
      name: `Budget ${overrides.id}`,
      amount: overrides.amount,
      period,
      categoryNames: ['groceries'],
      alertThreshold: 80,
      alertEnabled: true,
      color: null,
      isActive: overrides.isActive ?? true,
      createdAt: '2026-01-01T00:00:00Z',
    },
    spent: overrides.spent,
    remaining,
    percentage,
    isOverBudget: overrides.isOverBudget ?? overrides.spent > overrides.amount,
    isAlertTriggered: overrides.isAlertTriggered ?? percentage >= 80,
    period: { startDate: '2026-12-01', endDate: '2026-12-31' },
  };
}

function payment(
  name: string,
  charges: Array<{ date: string; amount: number; status: 'charged' | 'expected' }>,
): RecurringPayment {
  const amount = charges[0]?.amount ?? 0;
  return {
    name,
    merchantKey: name.toLowerCase(),
    accountId: 1,
    accountName: 'Isracard',
    frequency: 'monthly',
    usualAmount: amount,
    monthlyCost: amount,
    annualCost: amount * 12,
    currencyCode: 'ILS',
    category: 'subscriptions',
    lastChargeDate: '2026-11-20',
    nextExpectedDate: charges.find((c) => c.status === 'expected')?.date ?? '2026-12-21',
    occurrences: 6,
    confidence: 'likely',
    kind: 'subscription',
    source: 'automatic',
    charges,
  };
}

describe('computeBudgetSign', () => {
  it('returns null without active monthly budgets', () => {
    expect(computeBudgetSign(undefined, '2026-12-17')).toBeNull();
    expect(computeBudgetSign([], '2026-12-17')).toBeNull();
    expect(
      computeBudgetSign(
        [budgetItem({ id: 1, amount: 12000, spent: 4000, period: 'yearly' })],
        '2026-12-17',
      ),
    ).toBeNull();
    expect(
      computeBudgetSign(
        [budgetItem({ id: 1, amount: 1000, spent: 500, isActive: false })],
        '2026-12-17',
      ),
    ).toBeNull();
  });

  it('computes used share and elevates tone on alert or over-budget', () => {
    expect(
      computeBudgetSign(
        [
          budgetItem({ id: 1, amount: 2000, spent: 1000, isAlertTriggered: false }),
          budgetItem({ id: 2, amount: 2000, spent: 1000, isAlertTriggered: false }),
        ],
        '2026-12-17',
      ),
    ).toEqual({ percent: 50, tone: 'default', isOver: false });

    expect(
      computeBudgetSign(
        [
          budgetItem({ id: 1, amount: 2000, spent: 1700, isAlertTriggered: true }),
          budgetItem({ id: 2, amount: 2000, spent: 400, isAlertTriggered: false }),
        ],
        '2026-12-17',
      ),
    ).toEqual({ percent: 53, tone: 'warning', isOver: false });

    expect(
      computeBudgetSign(
        [
          budgetItem({ id: 1, amount: 1000, spent: 1200, isOverBudget: true }),
          budgetItem({ id: 2, amount: 3000, spent: 500, isAlertTriggered: false }),
        ],
        '2026-12-17',
      ),
    ).toEqual({ percent: 43, tone: 'critical', isOver: true });
  });
});

describe('computeSubscriptionSign', () => {
  it('skips late charges and charges past seven days', () => {
    const list = [
      payment('LateOne', [{ date: '2026-12-15', amount: 120, status: 'expected' }]),
      payment('TooFar', [{ date: '2026-12-25', amount: 80, status: 'expected' }]),
      payment('AlreadyCharged', [{ date: '2026-12-18', amount: 90, status: 'charged' }]),
    ];
    expect(computeSubscriptionSign(list, '2026-12-17')).toBeNull();
  });

  it('picks the earliest non-late charge within seven days, breaking ties by amount', () => {
    const list = [
      payment('LateOne', [{ date: '2026-12-16', amount: 300, status: 'expected' }]),
      payment('Dropbox', [{ date: '2026-12-24', amount: 43, status: 'expected' }]),
      payment('SmallMon', [{ date: '2026-12-21', amount: 20, status: 'expected' }]),
      payment('Figma', [{ date: '2026-12-21', amount: 58, status: 'expected' }]),
    ];
    expect(computeSubscriptionSign(list, '2026-12-17')).toEqual({
      date: '2026-12-21',
      name: 'Figma',
      amount: 58,
      category: 'subscriptions',
    });
  });

  it('includes charges on today and on day +7', () => {
    expect(
      computeSubscriptionSign(
        [payment('Spotify', [{ date: '2026-12-17', amount: 24, status: 'expected' }])],
        '2026-12-17',
      )?.name,
    ).toBe('Spotify');

    expect(
      computeSubscriptionSign(
        [payment('Netflix', [{ date: '2026-12-24', amount: 55, status: 'expected' }])],
        '2026-12-17',
      )?.name,
    ).toBe('Netflix');
  });
});
