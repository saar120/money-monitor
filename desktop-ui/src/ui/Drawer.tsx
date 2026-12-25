import { Drawer as BaseDrawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { useLanguage } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { IconButton } from './Button';

const texts = defineText({
  en: { close: 'Close' },
  he: { close: 'סגירה' },
});

const widths = {
  sm: 'w-[min(360px,calc(100vw-1rem))]',
  md: 'w-[min(420px,calc(100vw-1rem))]',
  lg: 'w-[min(540px,calc(100vw-1rem))]',
};

interface DrawerProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement;
  title: string;
  width?: keyof typeof widths;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** End-edge drawer built on Base UI `Drawer`, with touch swipe-to-dismiss and RTL mirroring. */
export function Drawer({
  open,
  onOpenChange,
  trigger,
  title,
  width = 'md',
  footer,
  children,
  className,
}: DrawerProps) {
  const text = useText(texts);
  const isRtl = useLanguage() === 'he';

  return (
    <BaseDrawer.Root
      open={open}
      onOpenChange={onOpenChange}
      swipeDirection={isRtl ? 'left' : 'right'}
    >
      {trigger && <BaseDrawer.Trigger render={trigger} />}
      <BaseDrawer.Portal>
        <BaseDrawer.Backdrop
          className={cn(
            'fixed inset-0 z-40 bg-[rgb(14_15_18/0.24)] dark:bg-[rgb(0_0_0/0.56)]',
            'transition-opacity duration-[260ms] ease-out motion-reduce:transition-opacity',
            'data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-[180ms]',
          )}
        />
        <BaseDrawer.Viewport className="fixed inset-0 z-40">
          <BaseDrawer.Popup
            style={{
              transform: 'translateX(var(--drawer-swipe-movement-x, 0px))',
            }}
            className={cn(
              'fixed inset-y-2 end-2 flex flex-col overflow-hidden rounded-object bg-raised shadow-object outline-none squircle',
              'transition-[transform,opacity] duration-[260ms] ease-out data-swiping:transition-none',
              'data-starting-style:translate-x-[calc(100%+1rem)] rtl:data-starting-style:-translate-x-[calc(100%+1rem)]',
              'data-ending-style:translate-x-[calc(100%+1rem)] data-ending-style:duration-[180ms] rtl:data-ending-style:-translate-x-[calc(100%+1rem)]',
              'motion-reduce:transition-opacity motion-reduce:data-starting-style:translate-x-0 motion-reduce:data-starting-style:opacity-0',
              'motion-reduce:data-ending-style:translate-x-0 motion-reduce:data-ending-style:opacity-0',
              widths[width],
              className,
            )}
          >
            <BaseDrawer.Content className="flex min-h-0 grow flex-col">
              <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-4">
                <BaseDrawer.Title className="truncate text-heading text-ink">
                  {title}
                </BaseDrawer.Title>
                <BaseDrawer.Close
                  render={
                    <IconButton label={text.close} tooltip={false} className="-me-1.5">
                      <X size={16} aria-hidden />
                    </IconButton>
                  }
                />
              </header>
              <div className="min-h-0 grow overflow-y-auto px-5 py-4">{children}</div>
              {footer && (
                <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-3.5">
                  {footer}
                </footer>
              )}
            </BaseDrawer.Content>
          </BaseDrawer.Popup>
        </BaseDrawer.Viewport>
      </BaseDrawer.Portal>
    </BaseDrawer.Root>
  );
}
