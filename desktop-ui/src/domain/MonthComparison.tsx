import { formatAmountParts, useFormat } from '@/i18n/format';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import type { Month } from '@/lib/month';

const texts = defineText({
  en: {
    more: 'more',
    less: 'less',
    than: (month: string) => `than ${month}`,
    thanSamePoint: (month: string) => `than the same point in ${month}`,
    same: (month: string) => `Same as ${month}`,
    sameAtSamePoint: (month: string) => `Same as at this point in ${month}`,
  },
  he: {
    more: 'יותר',
    less: 'פחות',
    than: (month: string) => `מ${month}`,
    thanSamePoint: (month: string) => `מאותו שלב ב${month}`,
    same: (month: string) => `כמו ב${month}`,
    sameAtSamePoint: (month: string) => `כמו באותו שלב ב${month}`,
  },
});

export interface Comparison {
  readonly kind: 'more' | 'less' | 'same';
  /** Absolute difference in shekels. */
  readonly delta: number;
  readonly prevMonth: Month;
  /** An unfinished month is compared with the same days of the month before. */
  readonly samePoint: boolean;
}

/** "₪1,364 more than the same point in August", in the same words wherever spending is shown. */
export function MonthComparison({ kind, delta, prevMonth, samePoint }: Comparison) {
  const text = useText(texts);
  const month = useFormat().monthParts(prevMonth).month;
  if (kind === 'same') return samePoint ? text.sameAtSamePoint(month) : text.same(month);
  return (
    <>
      <span className={cn('font-[550]', kind === 'less' ? 'text-positive' : 'text-ink')}>
        <bdi dir="ltr" className="inline-block tabular-nums">
          {formatAmountParts(delta, 'ILS', { sign: 'never', decimals: 0 }).text}
        </bdi>{' '}
        {kind === 'less' ? text.less : text.more}
      </span>{' '}
      {samePoint ? text.thanSamePoint(month) : text.than(month)}
    </>
  );
}
