import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { useRef, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Shares hover delay and instant-handoff timing across tooltips inside a region. */
export function TooltipProvider({
  delay = 500,
  children,
}: {
  delay?: number;
  children: ReactNode;
}) {
  return (
    <BaseTooltip.Provider delay={delay} timeout={400}>
      {children}
    </BaseTooltip.Provider>
  );
}

interface TooltipProps {
  content: ReactNode;
  /** Optional shortcut hint rendered beside the text (for example `⌘K`). */
  keys?: string;
  side?: 'top' | 'bottom' | 'left' | 'right' | 'inline-start' | 'inline-end';
  align?: 'start' | 'center' | 'end';
  disabled?: boolean;
  children: ReactElement;
}

/** Shows a quiet 11/14 label after 500 ms on hover or keyboard focus, never on touch. */
export function Tooltip({
  content,
  keys,
  side = 'top',
  align = 'center',
  disabled = false,
  children,
}: TooltipProps) {
  const fromTouch = useRef(false);

  return (
    <BaseTooltip.Root
      disabled={disabled}
      onOpenChange={(open, details) => {
        if (open && fromTouch.current) details.cancel();
      }}
    >
      <BaseTooltip.Trigger
        delay={500}
        onPointerDown={(event) => {
          fromTouch.current = event.pointerType === 'touch';
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'touch') fromTouch.current = false;
        }}
        render={children}
      />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} align={align} sideOffset={6} className="z-50">
          <BaseTooltip.Popup
            className={cn(
              'origin-(--transform-origin) rounded-item bg-raised px-2 py-1 text-micro text-ink shadow-popup',
              'flex items-center gap-1.5 select-none',
              'transition-[opacity,transform] duration-[130ms] ease-out motion-reduce:transition-opacity',
              'data-starting-style:scale-96 data-starting-style:opacity-0',
              'data-ending-style:scale-96 data-ending-style:opacity-0 data-ending-style:duration-[90ms]',
              'motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100',
            )}
          >
            <span>{content}</span>
            {keys && (
              <kbd dir="ltr" className="rounded-[4px] bg-fill px-1 py-px text-micro text-faint">
                {keys}
              </kbd>
            )}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
