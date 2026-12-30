import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';

const texts = defineText({
  en: { close: 'Close' },
  he: { close: 'סגירה' },
});

const sizes = {
  '400': 'w-[min(400px,calc(100vw-2rem))]',
  '480': 'w-[min(480px,calc(100vw-2rem))]',
  '520': 'w-[min(520px,calc(100vw-2rem))]',
  '720': 'w-[min(720px,calc(100vw-2rem))]',
  large: 'w-[min(90vw,1120px)] h-[min(90vh,820px)]',
};

export type DialogSize = keyof typeof sizes;

interface DialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement;
  title: string;
  description?: string;
  size?: DialogSize;
  /** Optional footer bar anchored below the scrollable body. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Modal dialog on an `object` surface with 24% page dimming and 200ms / 120ms motion. */
export function Dialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  size = '480',
  footer,
  children,
  className,
}: DialogProps) {
  const text = useText(texts);
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <BaseDialog.Trigger render={trigger} />}
      <BaseDialog.Portal>
        <BaseDialog.Backdrop
          className={cn(
            'fixed inset-0 z-40 bg-[rgb(14_15_18/0.24)] dark:bg-[rgb(0_0_0/0.56)]',
            'transition-opacity duration-200 ease-out motion-reduce:transition-opacity',
            'data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-120',
          )}
        />
        <BaseDialog.Viewport className="fixed inset-0 z-40 grid place-items-center p-4">
          <BaseDialog.Popup
            className={cn(
              'flex max-h-[90vh] flex-col overflow-hidden rounded-object bg-raised shadow-object outline-none',
              'transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-opacity',
              'data-starting-style:translate-y-2 data-starting-style:scale-[0.97] data-starting-style:opacity-0',
              'data-ending-style:translate-y-2 data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-ending-style:duration-120',
              'motion-reduce:data-starting-style:translate-y-0 motion-reduce:data-starting-style:scale-100',
              'motion-reduce:data-ending-style:translate-y-0 motion-reduce:data-ending-style:scale-100',
              sizes[size],
              className,
            )}
          >
            <header className="flex shrink-0 items-start justify-between gap-3 px-6 pt-5 pb-3">
              <div className="grid min-w-0 grid-cols-1 gap-1">
                <BaseDialog.Title className="text-heading text-ink">{title}</BaseDialog.Title>
                {description && (
                  <BaseDialog.Description className="text-body text-muted">
                    {description}
                  </BaseDialog.Description>
                )}
              </div>
              <BaseDialog.Close
                render={
                  <IconButton label={text.close} tooltip={false} className="-me-1.5 -mt-0.5">
                    <X size={16} aria-hidden />
                  </IconButton>
                }
              />
            </header>

            <div className="min-h-0 grow overflow-y-auto px-6 pt-2 pb-5">{children}</div>

            {footer && (
              <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-6 py-4">
                {footer}
              </footer>
            )}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
