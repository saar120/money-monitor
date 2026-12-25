import { Button as BaseButton } from '@base-ui/react/button';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { Tooltip } from './Tooltip';

const variants = {
  primary: 'bg-ink text-on-ink font-[550] hover:bg-ink/88 active:bg-ink/82',
  secondary: 'bg-fill text-ink font-medium hover:bg-press',
  quiet: 'text-ink font-medium hover:bg-hover active:bg-press',
  critical: 'text-critical font-medium hover:bg-critical/10 active:bg-critical/16',
  /** Solid critical is reserved for the destructive confirm button inside a ConfirmDialog. */
  criticalSolid: 'bg-critical text-on-ink font-[550] hover:bg-critical/90 active:bg-critical/82',
};

const sizes = {
  md: 'h-[30px] px-2.5 gap-1.5 text-body',
  bar: 'h-8 px-3 gap-1.5 text-body',
  lg: 'h-[38px] px-4 gap-2 text-body',
};

const iconSizes = {
  md: 'size-[30px]',
  bar: 'size-8',
  lg: 'size-[38px]',
};

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

export interface ButtonProps extends Omit<ComponentProps<typeof BaseButton>, 'className'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Keeps the button's width steady while showing a progress ring. */
  busy?: boolean;
  /** Optional key hint rendered inside the button (for example `↵` or `⌘S`). */
  keys?: string;
  className?: string;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  busy = false,
  keys,
  disabled,
  children,
  className,
  ...props
}: ButtonProps) {
  const isSolid = variant === 'primary' || variant === 'criticalSolid';
  return (
    <BaseButton
      disabled={disabled || busy}
      focusableWhenDisabled={busy || props.focusableWhenDisabled}
      aria-busy={busy || undefined}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-control squircle press-scale focus-ring',
        'data-disabled:opacity-45',
        busy && 'data-disabled:opacity-100',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      <span className={cn('inline-flex items-center justify-center gap-1.5', busy && 'invisible')}>
        {children}
        {keys && (
          <Kbd
            className={cn(
              isSolid && 'bg-on-ink/16 text-on-ink/80',
              variant === 'critical' && 'bg-critical/12 text-critical',
            )}
          >
            {keys}
          </Kbd>
        )}
      </span>
      {busy && (
        <span aria-hidden className="absolute inset-0 grid place-items-center">
          <span className="size-3.5 animate-spin rounded-full border-[1.75px] border-current border-t-transparent" />
        </span>
      )}
    </BaseButton>
  );
}

/** Small keycap label used in buttons, menus, tooltips and search fields. */
export function Kbd({ children, className }: { children: string; className?: string }) {
  return (
    <kbd
      dir="ltr"
      className={cn(
        'inline-flex items-center rounded-[5px] bg-fill px-1.5 py-px font-sans text-micro text-faint',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'keys'> {
  label: string;
  /** Shortcut shown beside the label in the tooltip. */
  keys?: string;
  /** Set `false` when the button already opens a popover or tooltip of its own. */
  tooltip?: boolean;
}

/** A square icon button whose accessible name also drives its tooltip. */
export function IconButton({
  label,
  keys,
  tooltip = true,
  variant = 'quiet',
  size = 'md',
  className,
  ...props
}: IconButtonProps) {
  const button = (
    <Button
      variant={variant}
      size={size}
      aria-label={label}
      className={cn(
        'px-0',
        variant === 'quiet' && 'text-muted hover:text-ink',
        iconSizes[size],
        className,
      )}
      {...props}
    />
  );

  if (!tooltip) return button;
  return (
    <Tooltip content={label} keys={keys}>
      {button}
    </Tooltip>
  );
}
