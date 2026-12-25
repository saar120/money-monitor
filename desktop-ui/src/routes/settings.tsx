import { createFileRoute } from '@tanstack/react-router';
import { ComingPage } from '@/features/shell/ComingPage';

export const Route = createFileRoute('/settings')({
  component: () => <ComingPage name="settings" />,
});
