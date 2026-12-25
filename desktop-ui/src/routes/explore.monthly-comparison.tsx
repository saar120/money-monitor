import { createFileRoute } from '@tanstack/react-router';
import { ComingPage } from '@/features/shell/ComingPage';
import { monthAndOwner } from '@/lib/search-params';

export const Route = createFileRoute('/explore/monthly-comparison')({
  validateSearch: monthAndOwner,
  component: () => <ComingPage name="explore" />,
});
