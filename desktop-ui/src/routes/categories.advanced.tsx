import { createFileRoute, redirect } from '@tanstack/react-router';

/** An address from older versions. */
export const Route = createFileRoute('/categories/advanced')({
  validateSearch: (search: Record<string, unknown>) => search,
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/categories', search, replace: true });
  },
});
