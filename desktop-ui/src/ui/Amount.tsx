import { formatAmountParts, type AmountSign } from '@/i18n/format';
import { cn } from '@/lib/cn';
import { amountClass, partClass, type AmountSize, type AmountTone } from './amount-style';

export type { AmountSize, AmountTone } from './amount-style';

export interface AmountProps {
  value: number;
  currency?: string;
  size?: AmountSize;
  sign?: AmountSign;
  decimals?: number;
  /** `₪14k`. Screen readers still hear the whole amount. */
  compact?: boolean;
  tone?: AmountTone;
  className?: string;
}

/** Money with a quiet symbol and decimals. Screen readers hear the whole amount once. */
export function Amount({
  value,
  currency = 'ILS',
  size = 'body',
  sign = 'auto',
  decimals = 2,
  compact = false,
  tone = 'default',
  className,
}: AmountProps) {
  const parts = formatAmountParts(value, currency, { sign, decimals, compact });
  const whole = compact ? formatAmountParts(value, currency, { sign, decimals }).text : parts.text;
  return (
    <span
      dir="ltr"
      className={cn(amountClass(size, tone, parts.text.length), 'select-text', className)}
    >
      <span className="sr-only select-none">{whole}</span>
      {parts.sign && (
        <span aria-hidden className={partClass('sign', size, tone)}>
          {parts.sign}
        </span>
      )}
      {parts.symbol && (
        <span aria-hidden className={partClass('symbol', size, tone)}>
          {parts.symbol}
        </span>
      )}
      <span aria-hidden>{parts.integer}</span>
      {parts.decimals && (
        <span aria-hidden className={partClass('decimals', size, tone)}>
          {parts.decimals}
        </span>
      )}
      {parts.suffix && (
        <span aria-hidden className={partClass('suffix', size, tone)}>
          {parts.suffix.trim()}
        </span>
      )}
    </span>
  );
}
