import { createFileRoute } from '@tanstack/react-router';
import { ComingPage } from '@/features/shell/ComingPage';

export const Route = createFileRoute('/net-worth/assets/$id')({
  component: () => <ComingPage name="netWorth" />,
});
