import { NumberField as BaseNumberField } from '@base-ui/react/number-field';
import { Minus, Plus } from 'lucide-react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';

const texts = defineText({
  en: { decrement: 'Decrease', increment: 'Increase' },
  he: { decrement: 'הפחתה', increment: 'הגדלה' },
});

interface NumberFieldProps {
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  format?: Intl.NumberFormatOptions;
  label?: string;
  placeholder?: string;
  id?: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Stepper-backed number input built on Base UI `NumberField`. */
export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
  label,
  placeholder,
  id,
  invalid = false,
  disabled = false,
  className,
}: NumberFieldProps) {
  const text = useText(texts);
  return (
    <BaseNumberField.Root
      id={id}
      value={value}
      min={min}
      max={max}
      step={step}
      format={format}
      disabled={disabled}
      onValueChange={(next) => onChange(next)}
      className={cn('block w-full min-w-0', className)}
    >
      <BaseNumberField.Group
        dir="ltr"
        data-invalid={invalid || undefined}
        data-disabled={disabled || undefined}
        className="flex h-8 w-full min-w-0 items-center control-field"
      >
        <BaseNumberField.Decrement
          aria-label={text.decrement}
          className="grid size-8 shrink-0 place-items-center rounded-s-control text-muted press-scale hover:bg-hover hover:text-ink focus-ring-inset data-disabled:opacity-35"
        >
          <Minus size={13} aria-hidden />
        </BaseNumberField.Decrement>
        <BaseNumberField.Input
          aria-label={label}
          aria-invalid={invalid || undefined}
          placeholder={placeholder}
          className="h-full w-0 min-w-0 grow bg-transparent px-1 text-center text-body text-ink outline-none tabular-nums select-text placeholder:text-faint"
        />
        <BaseNumberField.Increment
          aria-label={text.increment}
          className="grid size-8 shrink-0 place-items-center rounded-e-control text-muted press-scale hover:bg-hover hover:text-ink focus-ring-inset data-disabled:opacity-35"
        >
          <Plus size={13} aria-hidden />
        </BaseNumberField.Increment>
      </BaseNumberField.Group>
    </BaseNumberField.Root>
  );
}
