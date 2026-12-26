import { createFileRoute } from '@tanstack/react-router';
import { preload } from '@/api/query-client';
import { memberQueries } from '@/api/members';
import { categoryQueries } from '@/api/categories';
import { MonthlyPage } from '@/features/explore/PeriodPage';
import { historySearch } from '@/features/explore/search';
import { summaryQueries } from '@/api/summary';
import { monthPeriods, thisMonth } from '@/lib/month';
import { ownerFilters } from '@/lib/owner';
import { todayInIsrael } from '@shared/dates';
export const Route = createFileRoute('/explore/monthly-comparison')({
  validateSearch: historySearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) =>
    preload(
      memberQueries.all(),
      categoryQueries.all(),
      summaryQueries.cashflowDetail({
        ...monthPeriods(deps.month ?? thisMonth(), todayInIsrael()).current,
        ...ownerFilters(deps.owner),
      }),
    ),
  component: MonthlyPage,
});
