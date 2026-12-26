import { shiftMonth, type RecurringCharge } from '../../../src/shared/subscription-calendar.ts';
import type { FixtureScenario, Transaction } from '../fixtures.ts';
import type { RecurringPayment, RecurringPaymentDetail, RecurringPayments } from '../mobile-api.ts';
import { fixtureCategoryName } from '../translations.ts';
import { paymentTotals } from './model.ts';

const amex = 'Amex · 1004',
  isracard = 'Isracard · 3098',
  bank = 'One Zero · 4421';
type Plan = [string, number, number, string, string, RecurringPayment['source']?];
const plans: Plan[] = [
  ['Notion', 2, 46, 'Subscriptions', isracard],
  ['Holmes Place', 4, 219, 'Health', amex],
  ['Apple.com/bill', 6, 39.9, 'Subscriptions', amex],
  ['Spotify', 11, 23.9, 'Subscriptions', isracard],
  ['חברת החשמל', 18, 340, 'Utilities', bank],
  ['Figma', 21, 58, 'Subscriptions', amex],
  ['Dropbox', 24, 43, 'Subscriptions', isracard],
  ['Netflix', 28, 54.9, 'Subscriptions', amex],
  ['OpenAI', 11, 20, 'Subscriptions', amex],
  ['YouTube Premium', 11, 23.9, 'Entertainment', isracard],
  ['Partner', 21, 99, 'Utilities', bank],
  ['Canva', 15, 49, 'Subscriptions', isracard],
  ['Headspace', 12, 32, 'Health', amex, 'suggestion'],
  ['Wolt+', 22, 29, 'Dining', isracard, 'suggestion'],
  ['Audible', 16, 55, 'Subscriptions', amex, 'excluded'],
];
const changed = '2026-03-02';
const oldPrice = 36;
export function fixtureRecurringPayments(scenario: FixtureScenario): RecurringPayments {
  const today = scenario.currentDate,
    month = today.slice(0, 7);
  const empty = scenario.name === 'no-transactions' || scenario.name === 'light-data';
  const rows = (empty ? [] : plans).map(
    ([name, day, amount, category, accountName, source = 'automatic']): RecurringPayment => {
      const interval = name === 'חברת החשמל' ? 2 : 1;
      const charges: RecurringCharge[] = [];
      for (let offset = name === 'Notion' ? -9 : -3; offset <= 12; offset++) {
        if (offset % interval) continue;
        const date = `${shiftMonth(month, offset)}-${String(day).padStart(2, '0')}`;
        const late = scenario.name === 'needs-attention' && name === 'Holmes Place' && offset === 0;
        charges.push({
          date,
          amount: name === 'Notion' && date < changed ? oldPrice : amount,
          status: !late && date <= today ? 'charged' : 'expected',
        });
      }
      const charged = charges.filter((c) => c.status === 'charged');
      return {
        accountId: 'demo-' + accountName.slice(-4),
        merchantKey: name,
        name,
        accountName,
        category: fixtureCategoryName(category),
        currencyCode: name === 'OpenAI' ? 'USD' : 'ILS',
        usualAmount: amount,
        monthlyCost: amount / interval,
        annualCost: Math.round((amount * 1200) / interval) / 100,
        frequency: interval === 2 ? 'everyTwoMonths' : 'monthly',
        occurrences: charged.length,
        lastChargeDate: charged[charged.length - 1]!.date,
        nextExpectedDate: charges[charged.length]!.date,
        confidence: source === 'suggestion' ? 'possible' : 'likely',
        kind: category === 'Utilities' ? 'serviceBill' : 'subscription',
        source,
        charges,
      };
    },
  );
  const payments = rows.filter((p) => p.source === 'automatic');
  return {
    asOfDate: today,
    payments,
    suggestions: rows.filter((p) => p.source === 'suggestion'),
    excluded: rows.filter((p) => p.source === 'excluded'),
    totals: paymentTotals(payments),
    classificationPending: false,
  };
}

export function fixtureRecurringPaymentDetail(
  scenario: FixtureScenario,
  merchantKey: string,
): RecurringPaymentDetail | null {
  const { payments, suggestions, excluded } = fixtureRecurringPayments(scenario);
  const payment = [...payments, ...suggestions, ...excluded].find(
    (p) => p.merchantKey === merchantKey,
  );
  if (!payment) return null;
  const row = (date: string, amount: number, inPattern: boolean) => ({
    id:
      scenario.transactions.find(
        (t) => t.merchant === merchantKey && t.occurredAt.slice(0, 10) === date,
      )?.id ?? `demo-${merchantKey}-${date}`,
    date,
    amount,
    description: payment.name,
    inPattern,
  });
  const transactions = payment.charges
    .filter((c) => c.status === 'charged')
    .map((c) => row(c.date, c.amount, true));
  if (merchantKey === 'Apple.com/bill')
    transactions.push(row('2026-08-19', 12.9, false), row('2026-07-22', 19.9, false));
  return {
    payment,
    previousAmount: merchantKey === 'Notion' ? oldPrice : null,
    changedOnDate: merchantKey === 'Notion' ? changed : null,
    transactions: transactions.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

export function fixtureSubscriptionTransaction(
  scenario: FixtureScenario,
  id: string,
): Transaction | null {
  if (!id.startsWith('demo-')) return null;
  const detail = fixtureRecurringPaymentDetail(scenario, id.slice(5, -11));
  const row = detail?.transactions.find((t) => t.id === id);
  if (!detail || !row) return null;
  const { payment } = detail;
  return {
    id,
    occurredAt: row.date + 'T09:00:00+03:00',
    effectiveDate: row.date,
    merchant: payment.name,
    amount: -row.amount,
    category: payment.category ?? 'Subscriptions',
    account: payment.accountName,
    accountId: payment.accountId,
    currencyCode: payment.currencyCode,
    owner: 'Shared',
    included: true,
  };
}
