import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { PageLight, type PageLightProps } from './PageLight';

export interface PageFrameProps {
  title: string;
  /** Shown instead of the title, such as the month. The title stays the page's heading. */
  heading?: ReactNode;
  /** The page's views, in the middle of the header. */
  tabs?: ReactNode;
  /** Controls for the whole page, at the end of the header. */
  toolbar?: ReactNode;
  /** Colours of the largest things on the page. */
  light?: Pick<PageLightProps, 'first' | 'second'>;
  /** Uses the whole width, for a page that is one long list. Others keep one column. */
  wide?: boolean;
  /** What stands beside the scroll area. */
  aside?: ReactNode;
  children: ReactNode;
}

const columnWidth = 'mx-auto w-full max-w-[1296px]';
const columnSides = 'px-7 max-[960px]:px-5';

/**
 * A header the window is dragged by, and one scroll area below it. Pages use `Page`, which adds the
 * rail; the pages loaded at start (not found, crashed) use this, so they do not bring the drawer.
 */
export function PageFrame({
  title,
  heading,
  tabs,
  toolbar,
  light,
  wide,
  aside,
  children,
}: PageFrameProps) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    document.title = `${title} · Money Monitor`;
  }, [title]);

  return (
    <div className="relative flex h-full min-w-0 grow flex-col overflow-hidden bg-canvas">
      <PageLight {...light} />

      <header
        className={cn(
          'drag-region relative z-20 h-[52px] shrink-0 border-b',
          'transition-[background-color,border-color] duration-150 ease-out motion-reduce:transition-none',
          'pr-[var(--window-controls-right)] rtl:pr-0 rtl:pl-[var(--window-controls-left)]',
          scrolled ? 'border-line bg-canvas/80 backdrop-blur-md' : 'border-transparent',
        )}
      >
        <div className={cn('flex h-full items-center gap-3', !wide && columnWidth, columnSides)}>
          <div className={cn('flex min-w-0 grow items-center', tabs && 'basis-0')}>
            <h1 className={heading ? 'sr-only' : 'truncate text-title text-ink'}>{title}</h1>
            {heading}
          </div>
          {tabs}
          {(toolbar ?? tabs) && (
            <div className={cn('flex items-center justify-end gap-2', tabs && 'grow basis-0')}>
              {toolbar}
            </div>
          )}
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 grow">
        {/* The router remembers this element's scroll position for Back and Forward. */}
        <main
          id="main"
          data-scroll-restoration-id="main"
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
          className="min-w-0 grow overflow-y-auto overscroll-contain"
        >
          {wide ? (
            children
          ) : (
            <div className={cn('min-h-full pt-2.5 pb-10', columnWidth, columnSides)}>
              {children}
            </div>
          )}
        </main>

        {aside}
      </div>
    </div>
  );
}
