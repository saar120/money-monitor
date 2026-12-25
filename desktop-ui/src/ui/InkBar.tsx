import { X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';

const texts = defineText({
  en: { dismiss: 'Dismiss' },
  he: { dismiss: 'סגירה' },
});

interface InkBarProps {
  /** Controls visibility. Rises 16px + opacity in 200ms, exits in 110ms. */
  open: boolean;
  label: ReactNode;
  children?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  /** `fixed` floats at the bottom centre of the viewport; `inline` lets a container place it. */
  placement?: 'fixed' | 'sticky' | 'inline';
  className?: string;
}

const placements = {
  fixed: 'fixed bottom-5 start-1/2 z-30 -translate-x-1/2 rtl:translate-x-1/2',
  sticky: 'sticky bottom-5 z-20 mx-auto w-fit',
  inline: 'w-fit',
};

/** Floating ink pill shared by unsaved-changes (`SaveBar`) and multi-select (`SelectionBar`). */
export function InkBar({
  open,
  label,
  children,
  onClose,
  closeLabel,
  placement = 'fixed',
  className,
}: InkBarProps) {
  const text = useText(texts);
  return (
    <div
      role="region"
      aria-live="polite"
      aria-hidden={!open || undefined}
      inert={!open}
      data-open={open || undefined}
      className={cn(
        placements[placement],
        'flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-full bg-ink ps-4 pe-1.5 py-1.5 text-body text-on-ink shadow-object',
        'transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
        !open && 'pointer-events-none translate-y-4 opacity-0 duration-110',
        className,
      )}
    >
      <span className="truncate font-[550]">{label}</span>
      {children && <div className="flex items-center gap-1.5">{children}</div>}
      {onClose && (
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          aria-label={closeLabel ?? text.dismiss}
          onClick={onClose}
          className="grid size-7 shrink-0 place-items-center rounded-full text-on-ink/75 press-scale hover:bg-on-ink/14 hover:text-on-ink focus-ring"
        >
          <X size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}

interface InkBarButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'quiet';
}

/** Action button calibrated for contrast on the inverted `InkBar` surface in both themes. */
export function InkBarButton({ variant = 'quiet', className, ...props }: InkBarButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-small press-scale focus-ring disabled:opacity-45',
        variant === 'primary'
          ? 'bg-on-ink font-[550] text-ink hover:bg-on-ink/90'
          : 'font-medium text-on-ink/88 hover:bg-on-ink/14 hover:text-on-ink',
        className,
      )}
      {...props}
    />
  );
}
