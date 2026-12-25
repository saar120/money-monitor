import { createFileRoute } from '@tanstack/react-router';
import { ComingPage } from '@/features/shell/ComingPage';

export const Route = createFileRoute('/explore/merchant/$name')({
  component: () => <ComingPage name="explore" />,
});
