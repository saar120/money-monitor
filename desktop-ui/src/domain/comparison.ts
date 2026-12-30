import type { Month } from '@/lib/month';
import { round2 } from '@/lib/round';

export interface Comparison {
  readonly kind: 'more' | 'less' | 'same';
  /** Absolute difference in shekels. */
  readonly delta: number;
  readonly prevMonth: Month;
  /** An unfinished month is compared with the same days of the month before. */
  readonly samePoint: boolean;
}

/** `null` when nothing was spent before: that is a month without data, not a month of saving. */
export function compareSpending(
  spent: number,
  previousSpent: number,
  prevMonth: Month,
  samePoint: boolean,
): Comparison | null {
  if (previousSpent <= 0) return null;
  const difference = round2(spent - previousSpent);
  const kind = Math.abs(difference) < 1 ? 'same' : difference < 0 ? 'less' : 'more';
  return { kind, delta: kind === 'same' ? 0 : Math.abs(difference), prevMonth, samePoint };
}
