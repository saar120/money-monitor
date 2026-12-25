import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useLocation } from '@tanstack/react-router';
import { RefreshCw } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { accountQueries } from '@/api/accounts';
import { settingsQuery } from '@/api/settings';
import { startSyncAll, syncQueries } from '@/api/sync';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { syncTexts } from './texts';

const LazySyncDockActive = lazy(() => import('./SyncDockActive'));

const railMedia = typeof window !== 'undefined' ? window.matchMedia('(max-width: 939px)') : null;

function useIsRail(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      railMedia?.addEventListener('change', onChange);
      return () => railMedia?.removeEventListener('change', onChange);
    },
    () => railMedia?.matches ?? false,
    () => false,
  );
}

type SyncText = (typeof syncTexts)['en'];

function formatRelativeSync(
  isoDate: string | null | undefined,
  nowMs: number,
  text: SyncText,
): string {
  if (!isoDate) return text.accountSync;
  const diffMs = Math.max(0, nowMs - Date.parse(isoDate));
  if (Number.isNaN(diffMs)) return text.accountSync;
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return text.syncedJustNow;
  if (minutes < 60) return text.syncedMinutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return text.syncedHours(hours);
  return text.syncedDays(Math.floor(hours / 24));
}

export interface SyncDockProps {
  onOpenChallenge?: () => void;
}

/**
 * Live sync control at the foot of the sidebar. Renders the lightweight rest state directly and
 * loads active/challenge/outcome cards lazily when a sync runs.
 */
export function SyncDock({ onOpenChallenge }: SyncDockProps) {
  const text = useText(syncTexts);
  const isRail = useIsRail();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const activeRoute = pathname === '/scraping' || pathname.startsWith('/scraping/');

  const { data: live } = useQuery(syncQueries.live());
  const [idleReady, setIdleReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIdleReady(true), 1_000);
    return () => window.clearTimeout(timer);
  }, []);
  const sessionsQuery = useQuery({
    ...syncQueries.sessions({ limit: 1 }),
    enabled: idleReady,
  });
  const accountsQuery = useQuery({
    ...accountQueries.all(),
    enabled: idleReady,
  });
  const settings = useQuery(settingsQuery);
  const syncAll = useMutation(startSyncAll);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const hasActiveState =
    live.active !== null ||
    live.otpChallenge !== null ||
    live.manualChallenge !== null ||
    live.lastOutcome !== null;

  if (hasActiveState) {
    return (
      <Suspense fallback={null}>
        <LazySyncDockActive
          active={live.active}
          otpChallenge={live.otpChallenge}
          manualChallenge={live.manualChallenge}
          outcome={live.lastOutcome}
          isRail={isRail}
          activeRoute={activeRoute}
          onOpenChallenge={onOpenChallenge}
        />
      </Suspense>
    );
  }

  const latestSession = sessionsQuery.data?.sessions[0];
  const latestCompleted = latestSession?.completedAt ?? latestSession?.startedAt ?? null;
  const label = formatRelativeSync(latestCompleted, nowMs, text);
  const accounts = accountsQuery.data ?? [];
  const canSync =
    settings.data?.demoMode !== true &&
    accounts.some((acc) => acc.isActive && !acc.manualScrapeOnly) &&
    !syncAll.isPending;

  if (isRail) {
    return (
      <Link
        to="/scraping"
        aria-current={activeRoute ? 'page' : undefined}
        aria-label={label}
        title={label}
        draggable={false}
        className={cn(
          'flex h-(--shell-nav-h) w-full items-center justify-center rounded-item text-muted focus-ring-inset',
          activeRoute
            ? 'bg-(--shell-current-bg) text-ink'
            : 'transition-colors duration-120 ease-out hover:bg-hover hover:text-ink hover:duration-0 motion-reduce:transition-none',
        )}
      >
        <RefreshCw size={16} strokeWidth={1.75} aria-hidden />
      </Link>
    );
  }

  return (
    <div
      className={cn(
        'group/sync flex h-(--shell-nav-h) items-center rounded-item px-[10px] text-small focus-ring-inset',
        activeRoute
          ? 'bg-(--shell-current-bg) font-[550] text-ink'
          : 'text-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-ink hover:duration-0 motion-reduce:transition-none',
      )}
    >
      <Link
        to="/scraping"
        aria-current={activeRoute ? 'page' : undefined}
        aria-label={label}
        draggable={false}
        className="flex min-w-0 grow items-center gap-[10px] rounded-small focus-ring"
      >
        <RefreshCw size={15} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <span data-shell-dim="" className="truncate">
          {label}
        </span>
      </Link>
      {canSync && (
        <button
          type="button"
          onClick={() => syncAll.mutate()}
          aria-label={text.syncNow}
          title={text.syncNow}
          className="ms-1 inline-flex size-6 shrink-0 items-center justify-center rounded-small text-muted opacity-0 transition-opacity duration-120 hover:bg-press hover:text-ink focus-ring group-hover/sync:opacity-100 group-focus-within/sync:opacity-100 focus-visible:opacity-100"
        >
          <RefreshCw size={13} strokeWidth={2} aria-hidden />
        </button>
      )}
    </div>
  );
}
