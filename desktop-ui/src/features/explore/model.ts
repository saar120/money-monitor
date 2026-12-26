import { isShekel } from '@shared/currency';
import { round2 } from '@/lib/round';
import { shiftMonth, type Month } from '@/lib/month';
import type { ExploreOverviewModel } from './overview/model';
import { neutralColor } from '@/domain/colors';

export function completedShekel(row: { status: string; chargedCurrency: string }) {
  return row.status === 'completed' && isShekel(row.chargedCurrency);
}
export function monthsEnding(month: Month, count: number) {
  return Array.from({ length: count }, (_, index) => shiftMonth(month, index - count + 1));
}
export function netSpent(rows: readonly { chargedAmount: number }[]) {
  return round2(-rows.reduce((total, row) => total + row.chargedAmount, 0)) || 0;
}
export function totals(rows: readonly { income: number; spent: number }[]) {
  const income = round2(rows.reduce((sum, row) => sum + row.income, 0));
  const spent = round2(rows.reduce((sum, row) => sum + row.spent, 0));
  const left = round2(income - spent);
  return { income, spent, left, averageLeft: round2(left / rows.length) };
}
export function stacks(models: readonly ExploreOverviewModel[], refunded: string) {
  const series = new Map<string, { id: string; label: string; color: string; values: number[] }>();
  models.forEach((model, index) => {
    for (const { id, label, color, amount } of [
      ...model.categories,
      { id: '__refunded__', label: refunded, color: neutralColor, amount: model.refunded },
    ]) {
      if (amount <= 0) continue;
      const item = series.get(id) ?? { id, label, color, values: models.map(() => 0) };
      item.values[index] = amount;
      series.set(id, item);
    }
  });
  return [...series.values()];
}
