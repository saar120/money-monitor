import type { BudgetProgress, BudgetPeriod, Budget } from '@/api/budgets';
import { monthlyBudgetsLeft } from '@/domain/budget-left';
import { daysInMonth } from '@/lib/month';
import { round2 } from '@/lib/round';

export function summary(
  progress: BudgetProgress[],
  month: string,
  today: string,
  choice?: BudgetPeriod,
) {
  const monthly = monthlyBudgetsLeft(progress, month, today);
  const annual = progress.filter((p) => p.budget.isActive && p.budget.period === 'yearly');
  const both = monthly.hasBudgets && annual.length > 0;
  const yearly = annual.length > 0 && (!monthly.hasBudgets || choice === 'yearly');
  const items = yearly ? annual : monthly.budgets;
  const planned = yearly
    ? round2(annual.reduce((s, p) => s + p.budget.amount, 0))
    : monthly.planned;
  const spent = yearly ? round2(annual.reduce((s, p) => s + p.spent, 0)) : monthly.spent;
  const year = month.slice(0, 4);
  const elapsed = yearly
    ? (Date.parse(today) - Date.parse(year + '-01-01')) / 86400000 + 1
    : Number(today.slice(-2));
  const days = yearly
    ? (Date.parse(year + '-12-31') - Date.parse(year + '-01-01')) / 86400000 + 1
    : daysInMonth(month);
  return {
    items,
    both,
    yearly,
    planned,
    spent,
    left: yearly ? round2(planned - spent) : monthly.left,
    percent: planned ? Math.round((spent / planned) * 100) : 0,
    attention: items.filter((p) => p.isAlertTriggered || p.isOverBudget).length,
    perDay: yearly ? null : monthly.perDay,
    lastDate: monthly.lastDate,
    pace: month === today.slice(0, 7) ? elapsed / days : null,
  };
}

export function available({ budget, spent }: BudgetProgress) {
  return Math.max(0, round2(budget.amount - Math.max(0.01, spent)));
}
export function steps(item: BudgetProgress) {
  return Math.floor(available(item) / 10) * 10;
}
export function transfer(from: Budget, to: Budget, amount: number) {
  return { fromId: from.id, toId: to.id, fromAmount: from.amount, toAmount: to.amount, amount };
}

export function rowSize(count: number, width: number) {
  const capacity = Math.max(1, Math.floor((width + 6) / 78));
  return Math.ceil(count / Math.ceil(count / capacity));
}
