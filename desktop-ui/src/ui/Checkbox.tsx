import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Check, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface CheckboxProps {
  checked?: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label next to the checkbox. Omit when paired with `ariaLabel`. */
  label?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

/** 16x16 accent checkbox with radius 5 (4 on Windows) and mixed (indeterminate) support. */
export function Checkbox({
  checked = false,
  indeterminate = false,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  className,
}: CheckboxProps) {
  const control = (
    <BaseCheckbox.Root
      checked={checked}
      indeterminate={indeterminate}
      disabled={disabled}
      aria-label={label ? undefined : ariaLabel}
      onCheckedChange={onChange}
      className={cn(
        'inline-grid size-4 shrink-0 place-items-center rounded-small bg-fill shadow-[inset_0_0_0_1px_var(--line)] press-scale focus-ring',
        'data-checked:bg-accent data-checked:text-on-accent data-checked:shadow-none',
        'data-indeterminate:bg-accent data-indeterminate:text-on-accent data-indeterminate:shadow-none',
        'data-disabled:opacity-45',
        !label && className,
      )}
    >
      <BaseCheckbox.Indicator
        keepMounted
        className="grid place-items-center data-unchecked:opacity-0"
      >
        {indeterminate ? (
          <Minus size={11} strokeWidth={2.75} aria-hidden />
        ) : (
          <Check size={11} strokeWidth={2.75} aria-hidden />
        )}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );

  if (!label) return control;

  return (
    <label
      className={cn(
        'inline-flex items-center gap-2 text-body text-ink',
        disabled && 'opacity-45',
        className,
      )}
    >
      {control}
      <span>{label}</span>
    </label>
  );
}
