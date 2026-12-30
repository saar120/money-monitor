import { useMutation } from '@tanstack/react-query';
import { Outlet, useLocation } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useDesktopEvents } from '@/api/desktop';
import { isSyncActive, startSyncAll, useSyncConnection } from '@/api/sync';
import { bridge } from '@/platform/bridge';
import { outEasing } from '@/lib/motion';
import { useDesktopCommands } from './desktop-commands';
import { Sidebar } from './Sidebar';
import { TitleBar } from './TitleBar';

export interface AppShellProps {
  syncDock?: ReactNode;
  extra?: ReactNode;
}

export function AppShell({ syncDock, extra }: AppShellProps) {
  useSyncConnection();
  useDesktopEvents();
  const syncAll = useMutation(startSyncAll);
  const pathname = useLocation({ select: (loc) => loc.pathname });

  // Tracks whether the next navigation was triggered by the keyboard (instant, no motion).
  const instantNavRef = useRef(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousPathRef = useRef<string | null>(null);

  function openPalette() {
    window.dispatchEvent(new CustomEvent('mm:open-palette'));
  }

  function markKeyboardNav() {
    instantNavRef.current = true;
  }

  function markPointerNav() {
    instantNavRef.current = false;
  }

  function consumeInstantNav(): boolean {
    const value = instantNavRef.current;
    instantNavRef.current = false;
    return value;
  }

  useDesktopCommands({
    onSync: () => {
      if (!isSyncActive() && !syncAll.isPending) syncAll.mutate();
    },
    onPalette: openPalette,
    onKeyboardNavigate: markKeyboardNav,
  });

  // First paint and pointer page changes fade page content in over 100ms; keyboard changes cut.
  useLayoutEffect(() => {
    const el = contentRef.current;
    const isFirstPaint = previousPathRef.current === null;
    const changed = previousPathRef.current !== pathname;
    previousPathRef.current = pathname;
    if (!el || !changed) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || (!isFirstPaint && instantNavRef.current)) return;

    for (const anim of el.getAnimations()) anim.cancel();
    el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 100,
      easing: outEasing,
    });
  }, [pathname]);

  if (pathname === '/setup') {
    return (
      <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
        {bridge && <div className="drag-region h-10 shrink-0" />}
        <div className="flex min-h-0 grow flex-col">
          <Outlet />
        </div>
      </div>
    );
  }

  if (sessionStorage.getItem('chart-capture')) return <Outlet />;
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <TitleBar onOpenSearch={openPalette} />
      <div className="flex min-h-0 grow">
        <Sidebar
          onOpenSearch={openPalette}
          consumeInstantNav={consumeInstantNav}
          onPointerNav={markPointerNav}
          syncDock={syncDock}
        />
        <div className="shell-panel relative flex min-h-0 min-w-0 grow flex-col">
          <div ref={contentRef} className="flex h-full min-h-0 min-w-0 grow flex-col">
            <Outlet />
          </div>
        </div>
      </div>
      {extra}
    </div>
  );
}
