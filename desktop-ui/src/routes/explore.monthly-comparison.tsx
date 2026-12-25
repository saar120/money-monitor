import { createFileRoute } from '@tanstack/react-router';
import { ComingPage } from '@/features/shell/ComingPage';

export const Route = createFileRoute('/explore/monthly-comparison')({
  component: () => <ComingPage name="explore" />,
});
