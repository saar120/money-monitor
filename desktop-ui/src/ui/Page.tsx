import { useEffect, type ReactNode } from 'react';

interface PageProps {
  title: string;
  /** Controls for the whole page. They share the window's title bar. */
  toolbar?: ReactNode;
  children: ReactNode;
}

/** Frame of every page: a title bar the window is dragged by, and one scroll area below it. */
export function Page({ title, toolbar, children }: PageProps) {
  useEffect(() => {
    document.title = `${title} · Money Monitor`;
  }, [title]);

  return (
    <div className="flex h-full min-w-0 grow flex-col">
      <header className="drag-region flex h-12 shrink-0 items-center gap-3 border-b border-line ps-6 pe-6 ltr:pr-[calc(var(--window-controls-right)+1.5rem)] rtl:pl-[calc(var(--window-controls-left)+1.5rem)]">
        <h1 className="grow truncate font-semibold">{title}</h1>
        {toolbar}
      </header>
      {/* The router remembers this element's scroll position for Back and Forward. */}
      <main
        id="main"
        data-scroll-restoration-id="main"
        className="grow overflow-y-auto overscroll-contain"
      >
        {children}
      </main>
    </div>
  );
}
