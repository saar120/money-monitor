import { createFileRoute } from '@tanstack/react-router';
import { categoryQueries } from '@/api/categories';
import { preload, preloadIfFast } from '@/api/query-client';
import { recurringQueries } from '@/api/recurring';
import { subscriptionsSearch } from '@/features/subscriptions/search';
import { SubscriptionsPage } from '@/features/subscriptions/SubscriptionsPage';

export const Route = createFileRoute('/recurring-payments')({
  validateSearch: subscriptionsSearch,
  loader: () =>
    Promise.all([preloadIfFast(recurringQueries.list()), preload(categoryQueries.all())]),
  component: SubscriptionsPage,
});
