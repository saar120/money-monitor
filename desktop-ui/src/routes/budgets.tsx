import { todayInIsrael } from '@shared/dates';
import { createFileRoute } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { budgetQueries } from '@/api/budgets';
import { categoryQueries } from '@/api/categories';
import { preload } from '@/api/query-client';
import { BudgetsPage, BudgetsPending } from '@/features/budgets/BudgetsPage';
import { monthPeriods, thisMonth } from '@/lib/month';
import { month, id, oneOf } from '@/lib/search-params';

export const Route = createFileRoute('/budgets')({
  validateSearch: z.object({ add: id, month, budgetId: id, period: oneOf('monthly', 'yearly') }),
  loaderDeps: ({ search }) => ({
    month: search.month && search.month < thisMonth() ? search.month : thisMonth(),
  }),
  loader: ({ deps }) =>
    preload(
      budgetQueries.progress({
        referenceDate: monthPeriods(deps.month, todayInIsrael()).current.endDate,
      }),
      categoryQueries.all(),
    ),
  pendingMs: 150,
  pendingComponent: BudgetsPending,
  component: BudgetsPage,
});
