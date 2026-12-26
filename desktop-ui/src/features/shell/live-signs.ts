import { isLate } from '@shared/subscription-calendar';
import type { BudgetProgress } from '@/api/budgets';
import type { RecurringPayment } from '@/api/recurring';
import { monthlyBudgetsLeft } from '@/domain/budget-left';

export type BudgetRingTone = 'default' | 'warning' | 'critical';

export interface BudgetSign {
  readonly percent: number;
  readonly tone: BudgetRingTone;
  readonly isOver: boolean;
}

export interface SubscriptionSign {
  readonly date: string;
  readonly name: string;
  readonly amount: number;
  readonly category: string | null;
}

const DAY_MS = 86_400_000;

function addDaysIso(isoDate: string, days: number): string {
  const base = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return new Date(base + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Budget ring figure shared with Home (`monthlyBudgetsLeft`). Absent without active monthly
 * budgets. Turns `warning` when any monthly budget hit its alert and `critical` when any is over.
 */
export function computeBudgetSign(
  progress: readonly BudgetProgress[] | undefined,
  today: string,
): BudgetSign | null {
  if (!progress) return null;
  const month = today.slice(0, 7);
  const summary = monthlyBudgetsLeft(progress, month, today);
  if (!summary.hasBudgets) return null;

  const anyOver = summary.isOver || summary.budgets.some((item) => item.isOverBudget);
  const anyAlert = summary.budgets.some((item) => item.isAlertTriggered);
  const tone: BudgetRingTone = anyOver ? 'critical' : anyAlert ? 'warning' : 'default';

  return {
    percent: summary.percent,
    tone,
    isOver: anyOver,
  };
}

/**
 * Next expected subscription charge that is not late (`!isLate`), within 7 days inclusive.
 * Ties break by larger amount, then name.
 */
export function computeSubscriptionSign(
  payments: readonly RecurringPayment[] | undefined,
  today: string,
): SubscriptionSign | null {
  if (!payments || payments.length === 0) return null;
  const cutoff = addDaysIso(today, 7);

  let best: SubscriptionSign | null = null;
  for (const payment of payments) {
    for (const charge of payment.charges) {
      if (charge.status !== 'expected') continue;
      if (isLate(charge, today)) continue;
      if (charge.date > cutoff) continue;

      if (
        !best ||
        charge.date < best.date ||
        (charge.date === best.date && charge.amount > best.amount) ||
        (charge.date === best.date &&
          charge.amount === best.amount &&
          payment.name.localeCompare(best.name) < 0)
      ) {
        best = {
          date: charge.date,
          name: payment.name,
          amount: charge.amount,
          category: payment.category ?? null,
        };
      }
    }
  }

  return best;
}

const weekdayFormatters = {
  en: new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }),
  he: new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' }),
};

export function subscriptionDateLabel(date: string, language: 'en' | 'he', today: string) {
  if (date < addDaysIso(today, 7)) return shortWeekday(date, language);
  return new Intl.DateTimeFormat(language === 'he' ? 'he-IL' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));
}

export function shortWeekday(isoDate: string, language: 'en' | 'he'): string {
  const date = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return weekdayFormatters[language].format(date);
}
