import { shiftMonth, type RecurringCharge } from '../../../src/shared/subscription-calendar.ts';
import type { FixtureScenario } from '../fixtures.ts';
import type { RecurringPaymentDetail, RecurringPayments } from '../mobile-api.ts';

const demoSubscriptions = [
  ['Notion', 2, 46, 'Subscriptions'],
  ['Holmes Place', 4, 219, 'Health'],
  ['Apple.com/bill', 6, 39.9, 'Subscriptions'],
  ['Spotify', 11, 23.9, 'Subscriptions'],
  ['חברת החשמל', 18, 340, 'Utilities'],
  ['Figma', 21, 58, 'Subscriptions'],
  ['Dropbox', 24, 43, 'Subscriptions'],
  ['Netflix', 28, 54.9, 'Subscriptions'],
] as const;

/** Demo subscriptions: three charged months, then a year of expected charges. */
export function fixtureRecurringPayments(scenario: FixtureScenario): RecurringPayments {
  const today = scenario.currentDate;
  const empty = scenario.name === 'no-transactions' || scenario.name === 'light-data';
  const payments = (empty ? [] : demoSubscriptions).map(([name, day, amount, category]) => {
    const charges = Array.from({ length: 16 }, (_, index): RecurringCharge => {
      const date = `${shiftMonth(today.slice(0, 7), index - 3)}-${String(day).padStart(2, '0')}`;
      const isSimulatedLate =
        scenario.name === 'needs-attention' &&
        name === 'Holmes Place' &&
        date === `${today.slice(0, 7)}-04`;
      return {
        date,
        amount,
        status: !isSimulatedLate && date <= today ? 'charged' : 'expected',
      };
    });
    const charged = charges.filter((charge) => charge.status === 'charged');
    return {
      accountId: 'demo-account',
      merchantKey: name,
      name,
      accountName: 'Amex · 1004',
      category,
      currencyCode: 'ILS',
      usualAmount: amount,
      monthlyCost: amount,
      annualCost: Math.round(amount * 1200) / 100,
      frequency: 'monthly' as const,
      occurrences: charged.length,
      lastChargeDate: charged[charged.length - 1]!.date,
      nextExpectedDate: charges[charged.length]!.date,
      confidence: 'likely' as const,
      kind: 'subscription' as const,
      source: 'automatic' as const,
      charges,
    };
  });
  const monthlyCost =
    Math.round(payments.reduce((sum, payment) => sum + payment.monthlyCost, 0) * 100) / 100;
  return {
    asOfDate: today,
    payments,
    suggestions: [],
    excluded: [],
    totals: payments.length
      ? [
          {
            currencyCode: 'ILS',
            monthlyCost,
            annualCost: Math.round(monthlyCost * 1200) / 100,
          },
        ]
      : [],
    classificationPending: false,
  };
}

export function fixtureRecurringPaymentDetail(
  scenario: FixtureScenario,
  merchantKey: string,
): RecurringPaymentDetail | null {
  const payment = fixtureRecurringPayments(scenario).payments.find(
    (item) => item.merchantKey === merchantKey,
  );
  if (!payment) return null;
  return {
    payment,
    previousAmount: null,
    changedOnDate: null,
    transactions: payment.charges
      .filter((charge) => charge.status === 'charged')
      .reverse()
      .map(({ date, amount }) => ({
        id: `demo-${merchantKey}-${date}`,
        date,
        description: payment.name,
        amount,
        inPattern: true,
      })),
  };
}
