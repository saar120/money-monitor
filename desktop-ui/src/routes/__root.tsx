import { createRootRoute, redirect } from '@tanstack/react-router';
import { queryClient } from '@/api/query-client';
import { settingsQuery } from '@/api/settings';
import { AppShell } from '@/features/shell/AppShell';

export const Route = createRootRoute({
  // A new install goes to setup from any address. If settings cannot be read, the app still opens.
  beforeLoad: async ({ location }) => {
    if (location.pathname === '/setup') return;
    const settings = await queryClient
      .query({ ...settingsQuery, staleTime: 'static' })
      .catch(() => null);
    if (settings?.needsSetup) throw redirect({ to: '/setup' });
  },
  component: AppShell,
});
