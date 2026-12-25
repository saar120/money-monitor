import { todayInIsrael } from '@shared/dates';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';
import { budgetQueries } from '@/api/budgets';
import { categoryQueries } from '@/api/categories';
import { recurringQueries } from '@/api/recurring';
import { settingsQuery } from '@/api/settings';
import { transactionQueries } from '@/api/transactions';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { bridge } from '@/platform/bridge';
import { ariaShortcut, shortcutLabel } from '@/platform/shortcuts';
import {
  destinationTexts,
  footerDestinations,
  isDestinationActive,
  moneyDestinations,
  primaryDestinations,
  type SidebarDestination,
} from './destinations';
import {
  computeBudgetSign,
  computeSubscriptionSign,
  shortWeekday,
  type BudgetRingTone,
} from './live-signs';
import { usePins } from './pins';
import type { ShellMarkProps } from './ShellMarks';
import { shellTexts } from './texts';

const LazyShellMark = lazy(() => import('./ShellMarks'));
const LazyRailTooltip = lazy(() => import('./RailTooltip'));
const LazyPinnedSection = lazy(() => import('./PinnedSection'));
const LazySampleDataStrip = lazy(() => import('./SampleDataStrip'));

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

function useIdleReady(delayMs = 1_000): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let idleId: number | undefined;
    const timer = window.setTimeout(() => {
      if (typeof requestIdleCallback === 'function') {
        idleId = requestIdleCallback(() => setReady(true));
      } else {
        setReady(true);
      }
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
      if (idleId !== undefined && typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(idleId);
      }
    };
  }, [delayMs]);
  return ready;
}

export interface SidebarProps {
  onOpenSearch: () => void;
  /** True when the last navigation came from the keyboard (disables highlight slide). */
  consumeInstantNav: () => boolean;
  onPointerNav: () => void;
  syncDock?: ReactNode;
}

export function Sidebar({ onOpenSearch, consumeInstantNav, onPointerNav, syncDock }: SidebarProps) {
  const destText = useText(destinationTexts);
  const text = useText(shellTexts);
  const language = useLanguage();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const isRail = useIsRail();

  const today = todayInIsrael();
  // Defer secondary live-sign fetches so heavy endpoints (e.g. recurring detection) never compete
  // with the initial page load on the single-threaded backend; cached data still displays at once.
  const signsReady = useIdleReady();
  const reviewQuery = useQuery(transactionQueries.reviewCount());
  const budgetsQuery = useQuery({
    ...budgetQueries.progress({ referenceDate: today }),
    enabled: signsReady,
  });
  const recurringQuery = useQuery({
    ...recurringQueries.list(),
    enabled: signsReady,
  });
  const categoriesQuery = useQuery({
    ...categoryQueries.all(),
    enabled: signsReady,
  });
  const settings = useQuery(settingsQuery);

  const { pins, remove: removePin, move: movePin } = usePins();

  const reviewCount = reviewQuery.isError ? 0 : (reviewQuery.data ?? 0);
  const budgetSign = budgetsQuery.isError ? null : computeBudgetSign(budgetsQuery.data, today);
  const subscriptionSign = recurringQuery.isError
    ? null
    : computeSubscriptionSign(recurringQuery.data?.payments, today);

  const subCategoryColor = subscriptionSign?.category
    ? (categoriesQuery.data?.find((cat) => cat.name === subscriptionSign.category)?.color ?? null)
    : null;

  // Sliding highlight over the active row inside `<nav>`.
  const navRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const prevTopRef = useRef<number | null>(null);
  const [hasActiveInNav, setHasActiveInNav] = useState(false);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const pill = highlightRef.current;
    if (!nav || !pill) return;

    function syncHighlight(animate: boolean) {
      if (!nav || !pill) return;
      const active = nav.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!active) {
        setHasActiveInNav(false);
        prevTopRef.current = null;
        return;
      }

      const navRect = nav.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const top = activeRect.top - navRect.top + nav.scrollTop;
      const height = activeRect.height;

      pill.style.height = `${height}px`;
      const previousTop = prevTopRef.current;
      prevTopRef.current = top;
      setHasActiveInNav(true);

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      for (const anim of pill.getAnimations()) anim.cancel();

      if (animate && previousTop !== null && previousTop !== top && !reduced) {
        pill.style.transform = `translateY(${top}px)`;
        pill.animate(
          [{ transform: `translateY(${previousTop}px)` }, { transform: `translateY(${top}px)` }],
          { duration: 180, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' },
        );
      } else {
        pill.style.transform = `translateY(${top}px)`;
      }
    }

    const instant = consumeInstantNav();
    syncHighlight(!instant);

    const observer = new ResizeObserver(() => syncHighlight(false));
    observer.observe(nav);
    return () => observer.disconnect();
  }, [pathname, isRail, pins.length, consumeInstantNav]);

  const demoMode = settings.data?.demoMode === true;

  function renderNavRow(item: SidebarDestination) {
    const label = destText[item.name];
    const active = isDestinationActive(pathname, item.to);
    let ariaLabel = label;
    let sign: ReactNode = null;
    let railBadge: ReactNode = null;

    if (item.id === 'review' && reviewCount > 0) {
      ariaLabel = text.reviewAria(label, reviewCount);
      sign = (
        <span
          aria-hidden
          className="ms-auto inline-flex h-[17px] min-w-[17px] shrink-0 items-center justify-center rounded-full bg-ink px-[5px] text-[11px] font-[600] leading-[17px] text-on-ink tabular-nums"
        >
          {reviewCount}
        </span>
      );
      railBadge = (
        <span
          aria-hidden
          className="absolute top-0.5 end-0.5 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-ink px-1 text-[10px] font-[600] leading-[15px] text-on-ink tabular-nums"
        >
          {reviewCount}
        </span>
      );
    } else if (item.id === 'budgets' && budgetSign) {
      ariaLabel = budgetSign.isOver
        ? text.budgetsOverAria(label, budgetSign.percent)
        : text.budgetsAria(label, budgetSign.percent);
      sign = (
        <span aria-hidden className="ms-auto flex shrink-0 items-center">
          <BudgetRing percent={budgetSign.percent} tone={budgetSign.tone} />
        </span>
      );
      if (budgetSign.tone !== 'default') {
        railBadge = (
          <span
            aria-hidden
            className={cn(
              'absolute top-1.5 end-1.5 size-1.5 rounded-full',
              budgetSign.tone === 'critical' ? 'bg-critical' : 'bg-warning',
            )}
          />
        );
      }
    } else if (item.id === 'subscriptions' && subscriptionSign) {
      const weekday = shortWeekday(subscriptionSign.date, language);
      ariaLabel = text.subscriptionsAria(label, subscriptionSign.name, weekday);
      sign = (
        <span
          aria-hidden
          className="ms-auto flex shrink-0 items-center gap-1 text-[11.5px] font-[500] text-muted tabular-nums"
        >
          <span className="max-[1099px]:hidden">{weekday}</span>
          <MarkSlot
            kind="merchant"
            description={subscriptionSign.name}
            category={subscriptionSign.category}
            categoryColor={subCategoryColor}
          />
        </span>
      );
    }

    const Icon = item.icon;
    const linkEl = (
      <Link
        key={item.id}
        to={item.to}
        activeOptions={{ exact: item.to === '/', includeSearch: false }}
        aria-current={active ? 'page' : undefined}
        aria-label={ariaLabel}
        aria-keyshortcuts={item.shortcut && bridge ? ariaShortcut(item.shortcut) : undefined}
        draggable={false}
        onClick={(event: React.MouseEvent) => {
          if (event.detail !== 0) onPointerNav();
        }}
        className={cn(
          'relative z-10 flex h-(--shell-nav-h) shrink-0 items-center rounded-item text-body focus-ring-inset',
          isRail ? 'justify-center px-0' : 'gap-[9px] ps-[10px] pe-[8px]',
          active
            ? 'font-[550] text-ink'
            : 'text-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-ink hover:duration-0 motion-reduce:transition-none',
        )}
      >
        <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <span data-shell-dim="" className={cn('truncate', isRail && 'sr-only')}>
          {label}
        </span>
        {!isRail && sign}
        {isRail && railBadge}
      </Link>
    );

    if (isRail) {
      return (
        <RailWrap
          key={item.id}
          label={ariaLabel}
          keys={item.shortcut ? shortcutLabel(item.shortcut) : undefined}
        >
          {linkEl}
        </RailWrap>
      );
    }
    return linkEl;
  }

  return (
    <aside
      aria-label={destText.navigation}
      className="shell-chrome flex h-full w-[216px] shrink-0 flex-col pb-[10px] max-[1099px]:w-[200px] max-[939px]:w-[60px]"
    >
      {/* Top drag area (macOS traffic lights sit here; collapses to 12px in fullscreen/browser). */}
      <div className="drag-region h-(--shell-sidebar-pt) shrink-0" />

      {/* macOS and browser search entry (Windows/Linux show search in the 44px TitleBar). */}
      <div className="shell-sidebar-search mb-[10px] shrink-0 px-[10px]">
        <SearchButton isRail={isRail} onClick={onOpenSearch} />
      </div>

      <nav
        ref={navRef}
        className="relative flex min-h-0 grow flex-col overflow-y-auto overscroll-contain px-[10px]"
      >
        <div
          ref={highlightRef}
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-x-[10px] top-0 z-0 rounded-item bg-(--shell-current-bg)',
            !hasActiveInNav && 'opacity-0',
          )}
        >
          <span className="shell-accent-pill absolute start-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent" />
        </div>

        <div className="flex flex-col gap-0.5">{primaryDestinations.map(renderNavRow)}</div>

        <div className="mt-4 flex flex-col gap-0.5">{moneyDestinations.map(renderNavRow)}</div>

        {pins.length > 0 && (
          <Suspense fallback={null}>
            <LazyPinnedSection
              pins={pins}
              isRail={isRail}
              pathname={pathname}
              onPointerNav={onPointerNav}
              onMove={movePin}
              onRemove={removePin}
            />
          </Suspense>
        )}

        <div className="min-h-4 grow" />

        <div className="flex flex-col gap-0.5 pb-1">{footerDestinations.map(renderNavRow)}</div>
      </nav>

      <div className="shrink-0 px-[10px] pt-1">
        {syncDock}
        {demoMode && (
          <Suspense fallback={null}>
            <LazySampleDataStrip isRail={isRail} />
          </Suspense>
        )}
      </div>
    </aside>
  );
}

function SearchButton({ isRail, onClick }: { isRail: boolean; onClick: () => void }) {
  const text = useText(shellTexts);
  const shortcut = shortcutLabel('k');

  const button = (
    <button
      type="button"
      onClick={onClick}
      aria-label={text.openSearch}
      aria-keyshortcuts={ariaShortcut('k')}
      className={cn(
        'flex h-8 w-full items-center rounded-control bg-fill text-body text-muted transition-colors duration-120 ease-out hover:bg-press hover:text-ink hover:duration-0 focus-ring motion-reduce:transition-none',
        isRail ? 'justify-center px-0' : 'gap-[10px] px-[10px]',
      )}
    >
      <Search size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
      {!isRail && (
        <>
          <span data-shell-dim="" className="truncate">
            {text.search}
          </span>
          <kbd dir="ltr" aria-hidden className="ms-auto shrink-0 font-sans text-micro text-faint">
            {shortcut}
          </kbd>
        </>
      )}
    </button>
  );

  if (isRail) {
    return (
      <RailWrap label={text.search} keys={shortcut}>
        {button}
      </RailWrap>
    );
  }
  return button;
}

const RING_RADIUS = 6.6;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function BudgetRing({ percent, tone }: { percent: number; tone: BudgetRingTone }) {
  const share = Math.max(0, Math.min(1, percent / 100));
  const stroke =
    tone === 'critical' ? 'var(--critical)' : tone === 'warning' ? 'var(--warning)' : 'var(--ink)';

  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="9" r={RING_RADIUS} fill="none" stroke="var(--line)" strokeWidth="2.8" />
      {share > 0 && (
        <circle
          cx="9"
          cy="9"
          r={RING_RADIUS}
          fill="none"
          stroke={stroke}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray={`${(RING_CIRCUMFERENCE * share).toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`}
          transform="rotate(-90 9 9)"
        />
      )}
    </svg>
  );
}

function MarkSlot(props: ShellMarkProps) {
  return (
    <Suspense fallback={<span aria-hidden className="size-5 shrink-0 rounded-[8px] bg-fill" />}>
      <LazyShellMark {...props} />
    </Suspense>
  );
}

function RailWrap({
  label,
  keys,
  children,
}: {
  label: string;
  keys?: string;
  children: ReactElement;
}) {
  return (
    <Suspense fallback={children}>
      <LazyRailTooltip label={label} keys={keys}>
        {children}
      </LazyRailTooltip>
    </Suspense>
  );
}
