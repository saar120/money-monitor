import { createFileRoute } from '@tanstack/react-router';
import { ComingPage } from '@/features/shell/ComingPage';

export const Route = createFileRoute('/accounts/')({
  component: () => <ComingPage name="accounts" />,
});
