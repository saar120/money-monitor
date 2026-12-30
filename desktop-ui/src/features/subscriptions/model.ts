import type { RecurringPayment, RecurringPaymentsResult } from '@shared/api/recurring';
import {
  calendarHeadline,
  calendarRange,
  chargesInMonth,
  type CalendarEntry,
  type CalendarHeadline,
} from '@shared/subscription-calendar';
import type { Category } from '@/api/categories';
import { merchantColor, neutralColor } from '@/domain/colors';
import type { Month } from '@/lib/month';

export type PaymentIdentity = Pick<RecurringPayment, 'accountId' | 'currencyCode' | 'merchantKey'>;

export interface DayCharges {
  day: number;
  date: string;
  charges: CalendarEntry<RecurringPayment>[];
  /** True when every charge on this day has already been charged. */
  allCharged: boolean;
  /** True when at least one charge on this day is still expected. */
  hasExpected: boolean;
}

export interface MonthSummary {
  headline: CalendarHeadline;
  charges: CalendarEntry<RecurringPayment>[];
  expected: CalendarEntry<RecurringPayment>[];
  charged: CalendarEntry<RecurringPayment>[];
  byDay: ReadonlyMap<number, DayCharges>;
}

export interface HeroSideTotals {
  primary: { currencyCode: string; monthlyCost: number; annualCost: number } | null;
  others: Array<{ currencyCode: string; monthlyCost: number; annualCost: number }>;
}

export function paymentKey(payment: PaymentIdentity): string {
  return `${payment.accountId}:${payment.currencyCode}:${payment.merchantKey}`;
}

/** What is still to come, what is done, and the per-day map for one month. */
export function buildMonthSummary(
  payments: readonly RecurringPayment[],
  month: Month,
  asOfDate: string,
): MonthSummary {
  const headline = calendarHeadline(payments, month, asOfDate);
  const charges = chargesInMonth(payments, month);
  const expected: CalendarEntry<RecurringPayment>[] = [];
  const charged: CalendarEntry<RecurringPayment>[] = [];
  const grouped = new Map<number, CalendarEntry<RecurringPayment>[]>();

  for (const entry of charges) {
    if (entry.status === 'expected') expected.push(entry);
    else charged.push(entry);

    const day = Number(entry.date.slice(8, 10));
    const list = grouped.get(day);
    if (list) list.push(entry);
    else grouped.set(day, [entry]);
  }

  const byDay = new Map<number, DayCharges>();
  for (const [day, list] of grouped) {
    byDay.set(day, {
      day,
      date: list[0]!.date,
      charges: list,
      allCharged: list.every((item) => item.status === 'charged'),
      hasExpected: list.some((item) => item.status === 'expected'),
    });
  }

  return { headline, charges, expected, charged, byDay };
}

export function filterChargesByDay(
  charges: readonly CalendarEntry<RecurringPayment>[],
  selectedDay: number | null,
): readonly CalendarEntry<RecurringPayment>[] {
  if (selectedDay === null) return charges;
  return charges.filter((entry) => Number(entry.date.slice(8, 10)) === selectedDay);
}

/**
 * Navigation bounds for the calendar.
 * If excluding a subscription shrinks the range past the viewed month, turning back toward the
 * remaining range stays allowed while going further out is disabled.
 */
export function effectiveCalendarBounds(
  payments: readonly RecurringPayment[],
  viewedMonth: Month,
  asOfDate: string,
): { minMonth: Month; maxMonth: Month; range: { first: Month; last: Month } } {
  const range = calendarRange(payments, asOfDate);
  return {
    minMonth: viewedMonth < range.first ? viewedMonth : range.first,
    maxMonth: viewedMonth > range.last ? viewedMonth : range.last,
    range,
  };
}

/** Accepted subscriptions ordered by yearly cost descending, then name ascending. */
export function sortPaymentsByYearlyCost(
  payments: readonly RecurringPayment[],
): RecurringPayment[] {
  return [...payments].sort(
    (a, b) =>
      b.annualCost - a.annualCost || b.monthlyCost - a.monthlyCost || a.name.localeCompare(b.name),
  );
}

/** Primary currency (ILS when present, else largest) plus any other currencies for the hero side. */
export function heroSideTotals(totals: RecurringPaymentsResult['totals']): HeroSideTotals {
  if (totals.length === 0) return { primary: null, others: [] };
  const sorted = [...totals].sort(
    (a, b) => b.monthlyCost - a.monthlyCost || a.currencyCode.localeCompare(b.currencyCode),
  );
  const ilsIndex = sorted.findIndex((item) => item.currencyCode === 'ILS');
  const primaryIndex = ilsIndex >= 0 ? ilsIndex : 0;
  const primary = sorted[primaryIndex]!;
  const others = sorted.filter((_, index) => index !== primaryIndex);
  return { primary, others };
}

/** Earliest recorded or projected charge date for a payment (used on suggestion cards). */
export function earliestChargeDate(payment: Pick<RecurringPayment, 'charges'>): string | null {
  let earliest: string | null = null;
  for (const charge of payment.charges) {
    if (earliest === null || charge.date < earliest) earliest = charge.date;
  }
  return earliest;
}

/** Up to two data-driven colours for the page light; omitted when there are no subscriptions. */
export function subscriptionsPageLight(
  payments: readonly RecurringPayment[],
  categories: readonly Category[],
): { first: string; second?: string } | undefined {
  const colors = new Set(
    sortPaymentsByYearlyCost(payments).map((payment) => paymentColor(payment, categories)),
  );
  colors.delete(neutralColor);
  const [first, second] = colors;
  return first ? { first, second } : undefined;
}

export function paymentColor(payment: RecurringPayment, categories: readonly Category[]): string {
  const category = categories.find(({ name }) => name === payment.category);
  return merchantColor(payment.name, category?.color);
}
