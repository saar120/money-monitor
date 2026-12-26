import { createFileRoute, redirect } from '@tanstack/react-router';
import { queryClient } from '@/api/query-client';
import { settingsQuery } from '@/api/settings';
import { SetupPage } from '@/features/setup/SetupPage';
export const Route = createFileRoute('/setup')({
  beforeLoad: async () => {
    const current = await queryClient.query({ ...settingsQuery, staleTime: 0 });
    if (!current.needsSetup) throw redirect({ to: '/', replace: true });
  },
  component: SetupPage,
});
