import { useSyncExternalStore, type ReactNode } from 'react';
import { Drawer } from './Drawer';
import { PageFrame, type PageFrameProps } from './PageFrame';

export interface PageRail {
  label: string;
  content: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface PageProps extends Omit<PageFrameProps, 'aside'> {
  /** Details beside the page; a drawer when the window is narrow. */
  rail?: PageRail;
}

/** Frame of every page. */
export function Page({ rail, ...frame }: PageProps) {
  const roomForRail = useWideWindow();

  return (
    <>
      <PageFrame
        {...frame}
        aside={
          rail?.open &&
          roomForRail && (
            <aside
              aria-label={rail.label}
              className="m-[14px] ms-0 flex w-[344px] shrink-0 flex-col overflow-y-auto overscroll-contain rounded-object bg-raised shadow-object"
            >
              {rail.content}
            </aside>
          )
        }
      />
      {rail && !roomForRail && (
        <Drawer open={rail.open} onOpenChange={rail.onOpenChange} title={rail.label} width="sm">
          {rail.content}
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
