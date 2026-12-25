import type { BudgetProgress } from '@/api/budgets';
import { daysInMonth, type Month } from '@/lib/month';

export interface MonthlyBudgetsLeft {
  /** Active monthly budgets only; yearly budgets never count. */
  readonly budgets: readonly BudgetProgress[];
  readonly hasBudgets: boolean;
  /** Sum of active monthly budget limits. */
  readonly planned: number;
  /** Sum of spent across active monthly budgets. */
  readonly spent: number;
  /** Signed sum of `amount - spent` across active monthly budgets; negative when over budget. */
  readonly left: number;
  /** True when `left < 0`. */
  readonly isOver: boolean;
  /** Whole percentage used (`0` when `planned <= 0`). */
  readonly percent: number;
  /** Days strictly after the reference day in `month` (or all days for a coming month). */
  readonly daysRemaining: number;
  /** `Math.floor(left / daysRemaining)` when `left > 0 && daysRemaining > 0`, else `null`. */
  readonly perDay: number | null;
  /** ISO date of the last day of `month`, e.g. `2026-12-31`. */
  readonly lastDate: string;
}

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Single source of truth for "Left in budgets", shared by Home and Budgets.
 * Sums `amount - spent` over active monthly budgets from `GET /api/budgets/progress`.
 * Yearly and inactive budgets never count.
 */
export function monthlyBudgetsLeft(
  progress: readonly BudgetProgress[],
  month: Month,
  today: string,
  asOfDay?: number,
): MonthlyBudgetsLeft {
  const monthly = progress.filter(
    (item) => item.budget.isActive && item.budget.period === 'monthly',
  );
  const totalDays = daysInMonth(month);
  const lastDate = `${month}-${String(totalDays).padStart(2, '0')}`;

  const todayMonth = today.slice(0, 7);
  let daysRemaining = 0;
  if (month === todayMonth) {
    const currentDay = asOfDay ?? Number(today.slice(8, 10));
    daysRemaining = Math.max(0, totalDays - Math.max(0, Math.min(totalDays, currentDay)));
  } else if (month > todayMonth) {
    daysRemaining =
      asOfDay !== undefined ? Math.max(0, totalDays - Math.max(0, asOfDay)) : totalDays;
  }

  if (monthly.length === 0) {
    return {
      budgets: [],
      hasBudgets: false,
      planned: 0,
      spent: 0,
      left: 0,
      isOver: false,
      percent: 0,
      daysRemaining,
      perDay: null,
      lastDate,
    };
  }

  let planned = 0;
  let spent = 0;
  let left = 0;
  for (const item of monthly) {
    planned += item.budget.amount;
    spent += item.spent;
    left += round2(item.budget.amount - item.spent);
  }

  planned = round2(planned);
  spent = round2(spent);
  left = round2(left);

  const percent = planned > 0 ? Math.round((spent / planned) * 100) : 0;
  const isOver = left < 0;
  const perDay = left > 0 && daysRemaining > 0 ? Math.floor(left / daysRemaining) : null;

  return {
    budgets: monthly,
    hasBudgets: true,
    planned,
    spent,
    left,
    isOver,
    percent,
    daysRemaining,
    perDay,
    lastDate,
  };
}
