import { Radio as BaseRadio } from '@base-ui/react/radio';
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface RadioGroupProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  label?: string;
  orientation?: 'vertical' | 'horizontal';
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function RadioGroup<T extends string>({
  value,
  onChange,
  label,
  orientation = 'vertical',
  disabled = false,
  className,
  children,
}: RadioGroupProps<T>) {
  return (
    <BaseRadioGroup
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== value) onChange(next);
      }}
      className={cn(
        orientation === 'horizontal' ? 'flex flex-wrap items-center gap-4' : 'grid gap-2',
        className,
      )}
    >
      {children}
    </BaseRadioGroup>
  );
}

interface RadioProps {
  value: string;
  label: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function Radio({ value, label, disabled = false, className }: RadioProps) {
  return (
    <label
      className={cn(
        'inline-flex items-center gap-2 text-body text-ink',
        disabled && 'opacity-45',
        className,
      )}
    >
      <BaseRadio.Root
        value={value}
        disabled={disabled}
        className={cn(
          'inline-grid size-4 shrink-0 place-items-center rounded-full bg-fill shadow-[inset_0_0_0_1px_var(--line)] press-scale focus-ring',
          'data-checked:bg-accent data-checked:shadow-none data-disabled:opacity-45',
        )}
      >
        <BaseRadio.Indicator className="size-1.5 rounded-full bg-on-accent" />
      </BaseRadio.Root>
      <span>{label}</span>
    </label>
  );
}
