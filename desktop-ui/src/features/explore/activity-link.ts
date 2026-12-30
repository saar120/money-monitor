import { todayInIsrael } from '@shared/dates';
import { uncategorized } from '@/lib/category';
import { monthPeriods, type Month } from '@/lib/month';

/** Activity showing what a category's page adds up for that month. */
export function categoryActivity(category: string, month: Month, owner: string | undefined) {
  const { current, samePoint } = monthPeriods(month, todayInIsrael());
  return {
    month,
    owner,
    category,
    search: '',
    status: 'completed' as const,
    inclusion: 'included' as const,
    direction:
      category === uncategorized || category === 'income' ? ('expense' as const) : undefined,
    ...(samePoint ? { startDate: current.startDate, endDate: current.endDate } : {}),
  };
}
