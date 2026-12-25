import { todayInIsrael } from '@shared/dates';
import { createFileRoute } from '@tanstack/react-router';
import { categoryQueries } from '@/api/categories';
import { memberQueries } from '@/api/members';
import { preload } from '@/api/query-client';
import { summaryQueries } from '@/api/summary';
import {
  ExploreOverviewPage,
  ExplorePending,
} from '@/features/explore/overview/ExploreOverviewPage';
import { monthPeriods, thisMonth } from '@/lib/month';
import { ownerFilters } from '@/lib/owner';
import { monthAndOwner } from '@/lib/search-params';

export const Route = createFileRoute('/explore/')({
  validateSearch: monthAndOwner,
  loaderDeps: ({ search }) => ({
    month: search.month ?? thisMonth(),
    owner: search.owner,
  }),
  loader: ({ deps }) => {
    const today = todayInIsrael();
    const { current, previous } = monthPeriods(deps.month, today);
    const whose = ownerFilters(deps.owner);

    return preload(
      categoryQueries.all(),
      memberQueries.all(),
      summaryQueries.cashflow({
        startDate: current.startDate,
        endDate: current.endDate,
        ...whose,
      }),
      summaryQueries.cashflow({
        startDate: previous.startDate,
        endDate: previous.endDate,
        ...whose,
      }),
      summaryQueries.byGroup('spending-category', {
        startDate: current.startDate,
        endDate: current.endDate,
        ...whose,
      }),
      summaryQueries.byGroup('spending-category', {
        startDate: previous.startDate,
        endDate: previous.endDate,
        ...whose,
      }),
      summaryQueries.byGroup('month', {
        expensesOnly: true,
        ...whose,
      }),
    );
  },
  component: ExploreOverviewPage,
  pendingComponent: ExplorePending,
});
