import { lazyRouteComponent } from '@tanstack/react-router';
import { todayInIsrael } from '@shared/dates';
import { accountQueries } from '@/api/accounts';
import { budgetQueries } from '@/api/budgets';
import { categoryQueries } from '@/api/categories';
import { preloadIfFast } from '@/api/query-client';
import { recurringQueries } from '@/api/recurring';
import { transactionQueries } from '@/api/transactions';
import { getPins } from '@/domain/pins';

/** What the signs beside the destinations are made of. */
export const sidebarQueries = {
  review: () => transactionQueries.reviewCount(),
  budgets: () => budgetQueries.progress({ referenceDate: todayInIsrael() }),
  subscriptions: () => recurringQueries.list(),
  categories: () => categoryQueries.all(),
};

// Apart from the first script, because brand logos are big. Unlike `lazy`, these are drawn in the
// first frame when they were preloaded.
export const ShellMark = lazyRouteComponent(() => import('./ShellMarks'));
export const PinnedSection = lazyRouteComponent(() => import('./PinnedSection'));

/** For the root route: every page appears together with the signs and pins, not only Home. */
export async function preloadSidebar(): Promise<void> {
  const hasPins = getPins().length > 0;
  await Promise.all([
    preloadIfFast(
      ...Object.values(sidebarQueries).map((query) => query()),
      ...(hasPins ? [accountQueries.all()] : []),
    ),
    ShellMark.preload?.(),
    hasPins && PinnedSection.preload?.(),
  ]);
}
