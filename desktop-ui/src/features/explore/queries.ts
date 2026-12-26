import { todayInIsrael } from '@shared/dates';
import { transactionQueries } from '@/api/transactions';
import { monthPeriods, shiftMonth, thisMonth } from '@/lib/month';
import { ownerFilters } from '@/lib/owner';
import type { MonthAndOwner } from '@/lib/search-params';
import { uncategorized } from '@/lib/category';
export function detailQuery(search: MonthAndOwner & { range?: string }, category?: string) {
  const month = search.month ?? thisMonth();
  return transactionQueries.list({
    startDate: `${shiftMonth(month, 1 - Number(search.range ?? 6))}-01`,
    endDate: monthPeriods(month, todayInIsrael()).current.endDate,
    category,
    ignored: false,
    maxAmount: category === uncategorized || category === 'income' ? -0.01 : undefined,
    ...ownerFilters(search.owner),
  });
}
