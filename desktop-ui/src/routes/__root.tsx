import { useQuery } from '@tanstack/react-query';
import { createRootRoute, redirect, useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, useState } from 'react';
import { queryClient } from '@/api/query-client';
import { settingsQuery } from '@/api/settings';
import { syncQueries } from '@/api/sync';
import { Palette } from '@/features/palette/Palette';
import {
  destinationTexts,
  numberedDestinations,
  footerDestinations,
  extraDestinationIcons,
} from '@/features/shell/destinations';
import { useText } from '@/i18n/text';
import { shortcutLabel } from '@/platform/shortcuts';
import { AppShell } from '@/features/shell/AppShell';
import { preloadSidebar } from '@/features/shell/sidebar-data';
import { SyncDock } from '@/features/sync/SyncDock';

const LazyCodeDialog = lazy(() => import('@/features/sync/CodeDialog'));

const destinations = [
  ...numberedDestinations,
  ...footerDestinations,
  {
    name: 'categories',
    to: '/categories',
    icon: extraDestinationIcons.categories,
    shortcut: undefined,
  } as const,
  { name: 'sync', to: '/scraping', icon: extraDestinationIcons.sync, shortcut: undefined } as const,
];
function RootLayout() {
  const labels = useText(destinationTexts);
  const navigate = useNavigate();
  const { data: live } = useQuery(syncQueries.live());
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  const challenge = live.otpChallenge ?? live.manualChallenge;
  const mode: 'otp' | 'manual' = live.otpChallenge ? 'otp' : 'manual';
  const dialogOpen = challenge !== null && dismissedId !== challenge.challengeId;

  return (
    <AppShell
      syncDock={<SyncDock onOpenChallenge={() => setDismissedId(null)} />}
      extra={
        <>
          <Palette
            destinations={destinations.map(({ name, to, icon, shortcut }) => ({
              id: to,
              label: labels[name],
              words: [destinationTexts.en[name], destinationTexts.he[name]],
              icon,
              keys: shortcut ? shortcutLabel(shortcut) : undefined,
              run: () => void navigate({ to }),
            }))}
          />
          {challenge && dialogOpen ? (
            <Suspense fallback={null}>
              <LazyCodeDialog
                open={dialogOpen}
                onOpenChange={(open) => {
                  if (!open) setDismissedId(challenge.challengeId);
                }}
                mode={mode}
                challenge={challenge}
              />
            </Suspense>
          ) : null}
        </>
      }
    />
  );
}

export const Route = createRootRoute({
  // A new install goes to setup from any address. If settings cannot be read, the app still opens.
  beforeLoad: async ({ location }) => {
    if (location.pathname === '/setup' || sessionStorage.getItem('chart-capture')) return;
    const settings = await queryClient
      .query({ ...settingsQuery, staleTime: 'static' })
      .catch(() => null);
    if (settings?.needsSetup) throw redirect({ to: '/setup' });
  },
  loader: ({ location }) => (location.pathname === '/setup' ? undefined : preloadSidebar()),
  component: RootLayout,
});
