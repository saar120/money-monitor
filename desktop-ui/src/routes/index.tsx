import { todayInIsrael } from '@shared/dates';
import { createFileRoute } from '@tanstack/react-router';
import { accountQueries } from '@/api/accounts';
import { budgetQueries } from '@/api/budgets';
import { categoryQueries } from '@/api/categories';
import { memberQueries } from '@/api/members';
import { preload } from '@/api/query-client';
import { summaryQueries } from '@/api/summary';
import { transactionQueries } from '@/api/transactions';
import { HomePage, HomePending } from '@/features/home/HomePage';
import { homeReviewQueueQuery, monthTransactionsQuery } from '@/features/home/queries';
import { monthPeriods, thisMonth } from '@/lib/month';
import { ownerFilters } from '@/lib/owner';
import { monthAndOwner } from '@/lib/search-params';

export const Route = createFileRoute('/')({
  validateSearch: monthAndOwner,
  loaderDeps: ({ search }) => ({
    month: search.month ?? thisMonth(),
    owner: search.owner,
  }),
  loader: async ({ deps }) => {
    const today = todayInIsrael();
    const { current: range } = monthPeriods(deps.month, today);
    const whose = ownerFilters(deps.owner);

    await preload(
      accountQueries.all(),
      categoryQueries.all(),
      memberQueries.all(),
      budgetQueries.progress({ referenceDate: range.endDate }),
      summaryQueries.home({ startDate: range.startDate, ...whose }),
      monthTransactionsQuery({
        startDate: range.startDate,
        endDate: range.endDate,
        ...whose,
      }),
      transactionQueries.reviewCount(),
      homeReviewQueueQuery(),
    );
  },
  component: HomePage,
  pendingComponent: HomePending,
});
