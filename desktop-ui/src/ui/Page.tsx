import { useSyncExternalStore, type ReactNode } from 'react';
import { Drawer } from './Drawer';
import { PageFrame, type PageFrameProps } from './PageFrame';

export interface PageRail {
  label: string;
  content: ReactNode | ((mode: 'rail' | 'drawer') => ReactNode);
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Shown in the rail on wide windows while `open` is false, so opening a row never shifts the list. */
  idle?: ReactNode;
  idleLabel?: string;
  /** Lets `content` render its own object surface and entrance motion inside the 344px rail slot. */
  bare?: boolean;
}

export interface PageProps extends Omit<PageFrameProps, 'aside'> {
  /** Details beside the page; a drawer when the window is narrow. */
  rail?: PageRail;
}

/** Frame of every page. */
export function Page({ rail, ...frame }: PageProps) {
  const roomForRail = useWideWindow();
  const renderRailContent = (mode: 'rail' | 'drawer') =>
    rail ? (typeof rail.content === 'function' ? rail.content(mode) : rail.content) : null;

  return (
    <>
      <PageFrame
        {...frame}
        aside={
          rail &&
          roomForRail &&
          (rail.open ? (
            <aside
              aria-label={rail.label}
              className={
                rail.bare
                  ? 'm-[14px] ms-0 flex w-[344px] shrink-0 flex-col'
                  : 'm-[14px] ms-0 flex w-[344px] shrink-0 flex-col overflow-y-auto overscroll-contain rounded-object bg-raised shadow-object'
              }
            >
              {renderRailContent('rail')}
            </aside>
          ) : rail.idle ? (
            <aside
              aria-label={rail.idleLabel ?? rail.label}
              className="m-[14px] ms-0 flex w-[344px] shrink-0 flex-col overflow-y-auto overscroll-contain"
            >
              {rail.idle}
            </aside>
          ) : null)
        }
      />
      {rail && !roomForRail && (
        <Drawer open={rail.open} onOpenChange={rail.onOpenChange} title={rail.label} width="sm">
          {renderRailContent('drawer')}
        </Drawer>
      )}
    </>
  );
}

const wideWindow = window.matchMedia('(min-width: 1120px)');

function useWideWindow(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      wideWindow.addEventListener('change', onChange);
      return () => wideWindow.removeEventListener('change', onChange);
    },
    () => wideWindow.matches,
  );
}
