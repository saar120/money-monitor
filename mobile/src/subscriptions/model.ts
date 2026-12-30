import {
  calendarHeadline,
  chargesInMonth,
  isLate,
} from '../../../src/shared/subscription-calendar.ts';
import type { RecurringPayment, RecurringPayments } from '../mobile-api.ts';

export type Decision = 'include' | 'exclude' | 'auto';
export const paymentKey = ({ accountId, currencyCode, merchantKey }: RecurringPayment) =>
  `${accountId}:${currencyCode}:${merchantKey}`;

export function paymentTotals(
  payments: readonly RecurringPayment[],
  previous: RecurringPayments['totals'] = [],
) {
  const currencies = new Set([...previous, ...payments].map((p) => p.currencyCode));
  return [...currencies].flatMap((currencyCode) => {
    const rows = payments.filter((p) => p.currencyCode === currencyCode);
    const sum = (field: 'monthlyCost' | 'annualCost') =>
      Math.round(rows.reduce((total, p) => total + p[field], 0) * 100) / 100;
    return rows.length
      ? [{ currencyCode, monthlyCost: sum('monthlyCost'), annualCost: sum('annualCost') }]
      : [];
  });
}

export function applyDecision(
  result: RecurringPayments,
  payment: RecurringPayment,
  decision: Decision,
): RecurringPayments {
  const keep = (p: RecurringPayment) => paymentKey(p) !== paymentKey(payment);
  const payments = result.payments.filter(keep),
    suggestions = result.suggestions.filter(keep),
    excluded = result.excluded.filter(keep);
  if (decision === 'exclude') excluded.push({ ...payment, source: 'excluded' });
  else if (decision === 'auto' && payment.confidence === 'possible')
    suggestions.push({ ...payment, source: 'suggestion' });
  else payments.push({ ...payment, source: decision === 'include' ? 'manual' : 'automatic' });
  return {
    ...result,
    payments,
    suggestions,
    excluded,
    totals: paymentTotals(payments, result.totals),
  };
}

export function monthView(payments: readonly RecurringPayment[], month: string, today: string) {
  const entries = chargesInMonth(payments, month);
  const byDay = new Map<number, { entries: typeof entries; allCharged: boolean; late: boolean }>();
  for (const entry of entries) {
    const day = Number(entry.date.slice(-2));
    const group = byDay.get(day) ?? { entries: [], allCharged: true, late: false };
    group.entries.push(entry);
    group.allCharged &&= entry.status === 'charged';
    group.late ||= isLate(entry, today);
    byDay.set(day, group);
  }
  for (const group of byDay.values()) group.entries.sort((a, b) => b.amount - a.amount);
  return {
    headline: calendarHeadline(payments, month, today),
    coming: entries.filter((e) => e.status === 'expected'),
    charged: entries.filter((e) => e.status === 'charged').reverse(),
    byDay,
  };
}

export function byYearlyCost(payments: readonly RecurringPayment[]) {
  return [...payments].sort(
    (a, b) =>
      Number(b.currencyCode === 'ILS') - Number(a.currencyCode === 'ILS') ||
      a.currencyCode.localeCompare(b.currencyCode) ||
      b.annualCost - a.annualCost ||
      a.name.localeCompare(b.name),
  );
}
