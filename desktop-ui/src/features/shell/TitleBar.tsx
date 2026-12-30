import { Search } from 'lucide-react';
import { useText } from '@/i18n/text';
import { shellTexts } from './texts';

export interface TitleBarProps {
  onOpenSearch: () => void;
}

/**
 * Windows 11 and Linux 44px top strip: 16px app icon + name at start, centred 360x32 search
 * field that opens the command palette, and reserved caption space at the end.
 */
export function TitleBar({ onOpenSearch }: TitleBarProps) {
  const text = useText(shellTexts);

  return (
    <div className="shell-titlebar shell-chrome drag-region h-[44px] w-full shrink-0 grid-cols-[minmax(144px,1fr)_min(360px,calc(100%-296px))_minmax(144px,1fr)] items-center">
      <div className="flex min-w-0 items-center gap-2 ps-3">
        <img
          src="/favicon-32x32.png"
          alt=""
          width={16}
          height={16}
          draggable={false}
          className="size-4 shrink-0 rounded-[3px]"
        />
        <span data-shell-dim="" className="truncate text-small font-[500] text-ink">
          {text.appName}
        </span>
      </div>

      <button
        type="button"
        onClick={onOpenSearch}
        aria-label={text.openSearch}
        aria-keyshortcuts="Control+K"
        className="flex h-8 w-full items-center gap-2 rounded-control bg-fill px-2.5 text-small text-muted transition-colors duration-120 ease-out hover:bg-press hover:text-ink hover:duration-0 focus-ring motion-reduce:transition-none"
      >
        <Search size={15} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <span data-shell-dim="" className="truncate">
          {text.search}
        </span>
        <kbd dir="ltr" aria-hidden className="ms-auto shrink-0 font-sans text-micro text-faint">
          Ctrl+K
        </kbd>
      </button>

      <div className="h-full min-w-[var(--window-controls-right)]" aria-hidden />
    </div>
  );
}
