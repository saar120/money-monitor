/** Shared by the desktop and iPhone subscription calendars. Dates are YYYY-MM-DD, months YYYY-MM. */

export interface RecurringCharge {
  date: string;
  amount: number;
  status: 'charged' | 'expected';
}

interface CalendarPayment {
  currencyCode: string;
  charges: readonly RecurringCharge[];
}

export type CalendarEntry<P extends CalendarPayment> = RecurringCharge & { payment: P };

export interface CalendarHeadline {
  /** The current month counts what is left, later months what is due, earlier months what was charged. */
  kind: 'remaining' | 'due' | 'charged';
  totals: Array<{ currencyCode: string; amount: number }>;
}

const DAY = 86_400_000;

export function shiftMonth(month: string, by: number): string {
  const first = new Date(`${month}-01T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() + by);
  return first.toISOString().slice(0, 7);
}

/** Six Sunday-first weeks, so the page keeps its height when the month changes. */
export function monthGrid(month: string): string[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const sunday = first.getTime() - first.getUTCDay() * DAY;
  return Array.from({ length: 42 }, (_, day) =>
    new Date(sunday + day * DAY).toISOString().slice(0, 10),
  );
}

/** First and last month with a charge, always including the current month. */
export function calendarRange(payments: readonly CalendarPayment[], today: string) {
  const current = today.slice(0, 7);
  const range = { first: current, last: current };
  for (const { date } of payments.flatMap((payment) => payment.charges)) {
    const month = date.slice(0, 7);
    if (month < range.first) range.first = month;
    if (month > range.last) range.last = month;
  }
  return range;
}

/** Expected charges first, then completed ones, each in date order. */
export function chargesInMonth<P extends CalendarPayment>(
  payments: readonly P[],
  month: string,
): Array<CalendarEntry<P>> {
  return payments
    .flatMap((payment) =>
      payment.charges
        .filter((charge) => charge.date.startsWith(month))
        .map((charge) => ({ ...charge, payment })),
    )
    .sort((a, b) => b.status.localeCompare(a.status) || a.date.localeCompare(b.date));
}

/**
 * Expected on a day that has passed. It is still to come, so it stays in every "still coming"
 * total: the money has not left the account.
 */
export const isLate = (charge: Pick<RecurringCharge, 'date' | 'status'>, today: string): boolean =>
  charge.status === 'expected' && charge.date < today;

export function calendarHeadline(
  payments: readonly CalendarPayment[],
  month: string,
  today: string,
): CalendarHeadline {
  const current = today.slice(0, 7);
  const kind = month === current ? 'remaining' : month > current ? 'due' : 'charged';
  const status = kind === 'charged' ? 'charged' : 'expected';
  const amounts = new Map(payments.map((payment) => [payment.currencyCode, 0]));
  for (const entry of chargesInMonth(payments, month))
    if (entry.status === status)
      amounts.set(
        entry.payment.currencyCode,
        (amounts.get(entry.payment.currencyCode) ?? 0) + entry.amount,
      );
  const totals = [...amounts]
    .map(([currencyCode, amount]) => ({ currencyCode, amount: Math.round(amount * 100) / 100 }))
    .sort(
      (a, b) =>
        Number(b.currencyCode === 'ILS') - Number(a.currencyCode === 'ILS') ||
        b.amount - a.amount ||
        a.currencyCode.localeCompare(b.currencyCode),
    );
  const due = totals.filter((total) => total.amount > 0);
  return { kind, totals: due.length ? due : totals.slice(0, 1) };
}

export const PAGE_FLIP_MS = 760;

export interface CurlStrip {
  /** Top edge of the strip, relative to the binding. Positive z faces the viewer. */
  y: number;
  z: number;
  /** Radians from lying flat on the pad: π is folded over the rings, 1.5π hangs behind them. */
  angle: number;
}

/**
 * Bend a page into horizontal strips. The fold starts at the bottom edge, travels up to the
 * binding, and carries the page over the rings and behind the pad as progress goes 0 → 1.
 */
export function pageCurl(progress: number, strips: number, height: number): CurlStrip[] {
  'worklet';
  const smooth = (value: number) => {
    const x = Math.min(1, Math.max(0, value));
    return x * x * (3 - 2 * x);
  };
  const arc = 0.4 + 0.5 * progress;
  const fold = 1 - (1 + arc) * (0.35 * progress + 0.65 * smooth(progress));
  // The loose end may only drop behind the pad once the fold has cleared most of the page.
  const reach = Math.PI * (1 + 0.5 * smooth((progress - 0.4) / 0.4));
  const step = height / strips;
  const result: CurlStrip[] = [];
  let y = 0;
  let z = 0;
  for (let index = 0; index < strips; index++) {
    const angle = reach * smooth(((index + 0.5) / strips - fold) / arc);
    result.push({ y, z, angle });
    y += Math.cos(angle) * step;
    z += Math.sin(angle) * step;
  }
  return result;
}
