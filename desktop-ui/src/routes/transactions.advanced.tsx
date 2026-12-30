import { createFileRoute, redirect } from '@tanstack/react-router';
import { activitySearch } from '@/features/activity/search';

/** An address from older versions. */
export const Route = createFileRoute('/transactions/advanced')({
  validateSearch: activitySearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/transactions', search, replace: true });
  },
});
