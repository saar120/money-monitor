import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatMoneyDraft, formatMoneyValue } from './money-input';

const currencySymbols: Partial<Record<string, string>> = {
  ILS: '₪',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

interface MoneyInputProps {
  value: number | null;
  onChange: (value: number | null) => void;
  /** ISO currency code. Defaults to `ILS` (`₪`). */
  currency?: string;
  allowNegative?: boolean;
  maxDecimals?: number;
  placeholder?: string;
  label?: string;
  id?: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Currency field with the symbol in front, live thousands grouping, one decimal point, and a
 * caret that stays on the character being edited.
 */
export function MoneyInput({
  value,
  onChange,
  currency = 'ILS',
  allowNegative = false,
  maxDecimals = 2,
  placeholder = '0.00',
  label,
  id,
  invalid = false,
  disabled = false,
  className,
}: MoneyInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [text, setText] = useState(() => formatMoneyValue(value, maxDecimals));
  const [lastProp, setLastProp] = useState(value);
  const [focused, setFocused] = useState(false);

  if (value !== lastProp) {
    setLastProp(value);
    if (!focused) {
      setText(formatMoneyValue(value, maxDecimals));
    }
  }

  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    const node = inputRef.current;
    if (caret !== null && node && document.activeElement === node) {
      node.setSelectionRange(caret, caret);
    }
    pendingCaret.current = null;
  }, [text]);

  function applyRaw(raw: string, selectionStart: number) {
    const next = formatMoneyDraft(raw, selectionStart, { allowNegative, maxDecimals });
    pendingCaret.current = next.caret;
    setText(next.text);
    if (next.value !== value) {
      setLastProp(next.value);
      onChange(next.value);
    }
  }

  const symbol = currencySymbols[currency] ?? currency;

  return (
    <div
      dir="ltr"
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      className={cn('flex h-8 items-center gap-1.5 px-2.5 tabular-nums control-field', className)}
    >
      <span aria-hidden className="shrink-0 font-medium text-muted select-none">
        {symbol}
      </span>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        placeholder={placeholder}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(formatMoneyValue(value, maxDecimals));
        }}
        onKeyDown={(event) => {
          // Backspacing directly over a grouping comma removes the digit just before it.
          const node = event.currentTarget;
          const start = node.selectionStart;
          const end = node.selectionEnd;
          if (
            event.key === 'Backspace' &&
            start !== null &&
            end !== null &&
            start === end &&
            start > 1 &&
            text[start - 1] === ','
          ) {
            event.preventDefault();
            const raw = text.slice(0, start - 2) + text.slice(start);
            applyRaw(raw, start - 2);
          }
        }}
        onChange={(event) => {
          const caret = event.currentTarget.selectionStart ?? event.currentTarget.value.length;
          applyRaw(event.currentTarget.value, caret);
        }}
        className="h-full min-w-0 grow bg-transparent text-body text-ink outline-none tabular-nums select-text placeholder:text-faint"
      />
    </div>
  );
}
