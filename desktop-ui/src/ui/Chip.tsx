import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';

const texts = defineText({
  en: { remove: (label: string) => `Remove ${label}` },
  he: { remove: (label: string) => `הסרת ${label}` },
});

interface ChipProps {
  label: string;
  /** Optional second value shown beside the label in a filter chip (for example `Dining`). */
  value?: string;
  icon?: ReactNode;
  /** Toggle chip state. Omit for a removable filter chip. */
  pressed?: boolean;
  onPressedChange?: (pressed: boolean) => void;
  /** When set, renders a removable filter chip. */
  onRemove?: () => void;
  removeLabel?: string;
  /** Optional click action on the body of a filter chip. */
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

/** A 28px chip: either a toggle button or a filter pill with an inline remove control. */
export function Chip({
  label,
  value,
  icon,
  pressed,
  onPressedChange,
  onRemove,
  removeLabel,
  onClick,
  disabled = false,
  className,
}: ChipProps) {
  const text = useText(texts);

  if (onRemove) {
    return (
      <span
        data-disabled={disabled || undefined}
        className={cn(
          'inline-flex h-7 max-w-full items-center gap-1.5 rounded-control bg-fill ps-2.5 pe-1 text-small font-medium text-ink squircle',
          disabled && 'opacity-45',
          className,
        )}
      >
        {onClick ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-small py-0.5 focus-ring"
          >
            {icon}
            <span className="truncate">{label}</span>
            {value && <span className="truncate text-muted">{value}</span>}
          </button>
        ) : (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {icon}
            <span className="truncate">{label}</span>
            {value && <span className="truncate text-muted">{value}</span>}
          </span>
        )}
        <button
          type="button"
          disabled={disabled}
          aria-label={removeLabel ?? text.remove(label)}
          onClick={onRemove}
          className="grid size-5 shrink-0 place-items-center rounded-[5px] text-muted press-scale hover:bg-press hover:text-ink focus-ring"
        >
          <X size={12} aria-hidden />
        </button>
      </span>
    );
  }

  const isPressed = Boolean(pressed);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={pressed !== undefined ? isPressed : undefined}
      onClick={() => {
        onPressedChange?.(!isPressed);
        onClick?.();
      }}
      className={cn(
        'inline-flex h-7 max-w-full items-center gap-1.5 rounded-control px-2.5 text-small font-medium squircle press-scale focus-ring',
        isPressed
          ? 'bg-ink font-[550] text-on-ink hover:bg-ink/88'
          : 'bg-fill text-ink hover:bg-press',
        disabled && 'opacity-45',
        className,
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
      {value && (
        <span className={cn('truncate', isPressed ? 'text-on-ink/75' : 'text-muted')}>{value}</span>
      )}
    </button>
  );
}
