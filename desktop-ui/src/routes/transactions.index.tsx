import { createFileRoute, redirect } from '@tanstack/react-router';
import { accountQueries } from '@/api/accounts';
import { categoryQueries } from '@/api/categories';
import { memberQueries } from '@/api/members';
import { preload, queryClient } from '@/api/query-client';
import { summaryQueries } from '@/api/summary';
import { transactionQueries } from '@/api/transactions';
import { ActivityPage, ActivityPending } from '@/features/activity/ActivityPage';
import { activitySearch, hasDateRange, toFilters } from '@/features/activity/search';

export const Route = createFileRoute('/transactions/')({
  validateSearch: activitySearch,
  // Only what the list needs, so opening a transaction does not load it again.
  loaderDeps: ({ search }) => toFilters(search),
  // A link to one transaction opens the month it counts in.
  beforeLoad: async ({ search }) => {
    const { transactionId, month } = search;
    if (!transactionId || month || search.search || hasDateRange(search)) return;
    const found = await queryClient
      .query({ ...transactionQueries.detail(transactionId), staleTime: 'static' })
      .catch(() => null);
    if (found)
      throw redirect({
        to: '/transactions',
        search: { ...search, month: found.reportingDate.slice(0, 7) },
        replace: true,
      });
  },
  loader: ({ deps }) =>
    preload(
      transactionQueries.list(deps),
      transactionQueries.reviewCount(),
      summaryQueries.cashflowDetail({
        startDate: deps.startDate,
        endDate: deps.endDate,
        ...(deps.ownerType ? { ownerType: deps.ownerType, ownerMemberId: deps.ownerMemberId } : {}),
      }),
      categoryQueries.all(),
      memberQueries.all(),
      accountQueries.all(),
    ),
  pendingMs: 150,
  pendingComponent: ActivityPending,
  component: ActivityPage,
});
