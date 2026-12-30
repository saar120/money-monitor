import { cn } from '@/lib/cn';

export type AmountSize = 'hero' | 'lg' | 'md' | 'sm' | 'body' | 'small';
export type AmountTone = 'default' | 'positive' | 'warning' | 'critical' | 'muted' | 'inherit';
export type AmountPart = 'sign' | 'symbol' | 'integer' | 'decimals' | 'suffix';

const toneClasses: Record<AmountTone, string> = {
  default: 'text-ink',
  positive: 'text-positive',
  warning: 'text-warning',
  critical: 'text-critical',
  muted: 'text-muted',
  inherit: 'text-current',
};

const sizeClasses: Record<AmountSize, string> = {
  hero: 'text-figure-hero font-display',
  lg: 'text-figure-lg font-display',
  md: 'text-figure-md font-display',
  sm: 'text-figure-sm font-display',
  body: 'text-body font-[550]',
  small: 'text-small font-[550]',
};

/** The hero steps down before a very long amount leaves its column. */
function heroClass(length: number): string {
  if (length > 15) return sizeClasses.lg;
  if (length > 12) {
    return 'text-[56px]/[62px] font-[640] tracking-[calc(-0.045em+var(--figure-spacing))] font-display';
  }
  return sizeClasses.hero;
}

/** An amount reads left to right in both languages, and stays at the start of its line in Hebrew. */
export function amountClass(size: AmountSize, tone: AmountTone, length: number): string {
  return cn(
    'inline-flex w-fit items-baseline whitespace-nowrap tabular-nums',
    size === 'hero' ? heroClass(length) : sizeClasses[size],
    toneClasses[tone],
  );
}

const figures: readonly AmountSize[] = ['hero', 'lg', 'md'];

/** Everything around the whole number is quieter: half as high in a figure, lighter in a text. */
export function partClass(part: AmountPart, size: AmountSize, tone: AmountTone): string {
  const figure = figures.includes(size);
  if (part === 'integer') return '';
  if (part === 'sign') return figure ? 'mr-[0.04em]' : '';
  const coloured = tone !== 'default' && tone !== 'muted';
  return cn(
    figure ? 'text-[0.5em] font-semibold tracking-[-0.03em]' : 'font-normal',
    size === 'sm' && 'font-medium',
    figure && part === 'symbol' && 'mr-[0.1em]',
    part === 'suffix' && 'ml-[0.22em]',
    coloured ? 'opacity-70' : figure ? 'text-ghost' : 'text-muted',
  );
}
