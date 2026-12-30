import {
  categoryPalette,
  duration,
  easing,
  phoneColors,
  spring,
  tones,
  type ColorName,
  type Theme,
  type ToneStep,
} from '../../../src/shared/design/tokens.ts';
import { solid, tone } from '../../../src/shared/design/tone.ts';

export { categoryPalette, duration, easing, phoneColors, solid, spring, tone, tones };
export type { ColorName, Theme, ToneStep };

/** Uncategorised merchant fallback: white letter on neutral grey in both themes. */
export const NEUTRAL_MARK_BG = '#68707c';

/** Black brand marks use soft charcoal in dark mode so they never melt into the OLED black canvas. */
export const DARK_BRAND_BLACK = '#1d1e22';

/** Card and board geometry matching iPhone specification (`6-iphone.md` and `phone2.html`). */
export const PHONE_CARD = {
  marginHorizontal: 8,
  radius: 34,
  height: 402,
  headerTop: 20,
  headerHeight: 36,
  weekdayY: 78,
  gridPadInline: 10,
  gridTop: 88,
  gridBottom: 14,
} as const;

export interface FigureParts {
  readonly sign: '' | '−' | '+';
  readonly symbol: string;
  readonly integer: string;
  readonly decimals: string;
  readonly text: string;
  readonly digitCount: number;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  ILS: '₪',
  '₪': '₪',
  USD: '$',
  $: '$',
  EUR: '€',
  '€': '€',
  GBP: '£',
  '£': '£',
};

export function currencySymbol(currencyCode = 'ILS'): string {
  const known = CURRENCY_SYMBOLS[currencyCode];
  if (known) return known;
  try {
    const part = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((entry) => entry.type === 'currency');
    return part?.value ?? currencyCode;
  } catch {
    return currencyCode;
  }
}

export function formatFigureParts(
  value: number,
  currencyCode = 'ILS',
  options?: {
    decimals?: 0 | 2;
    sign?: 'auto' | 'always' | 'never';
  },
): FigureParts {
  const decimals = options?.decimals ?? 2;
  const signMode = options?.sign ?? 'auto';
  const rounded = decimals === 2 ? Math.round(value * 100) / 100 : Math.round(value);
  const abs = Math.abs(rounded);
  const sign: '' | '−' | '+' =
    signMode === 'never' || rounded === 0
      ? ''
      : rounded < 0
        ? '−'
        : signMode === 'always'
          ? '+'
          : '';

  const fixed = abs.toFixed(decimals);
  const [intRaw = '0', decRaw] = fixed.split('.');
  const integer = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decPart = decimals > 0 && decRaw !== undefined ? `.${decRaw}` : '';
  const symbol = currencySymbol(currencyCode);
  const text = `${sign}${symbol}${integer}${decPart}`;
  const digitCount = intRaw.length + (decRaw?.length ?? 0);

  return {
    sign,
    symbol,
    integer,
    decimals: decPart,
    text,
    digitCount,
  };
}
