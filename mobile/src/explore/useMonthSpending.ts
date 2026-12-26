import { useState } from 'react';
import { computePhoneHomeModel } from '@/design/home-model';
import { formatFigureParts, NEUTRAL_MARK_BG } from '@/design/tokens';
import { monthName } from '@/design/MonthPill';
import { t } from '@/localization';
import { useMoneyData, useOverviewMonth } from '@/MoneyData';
import { categoryLabel, fixtureCategoryName } from '@/translations';
import { spendingRows } from './model.ts';

export const categoryName = (name: string) => fixtureCategoryName(categoryLabel(name));

/**
 * The chosen month with the figure, comparison and categories that Home shows. The last month
 * stays on screen while the next one loads, so that its parts can move to their new places.
 */
export function useMonthSpending(initialMonth?: string) {
  const money = useMoneyData();
  const selected = useOverviewMonth(initialMonth);
  const [last, setLast] = useState(selected.overview);
  if (selected.overview && selected.overview !== last) setLast(selected.overview);
  const overview = selected.error ? null : (selected.overview ?? last);
  if (!overview) return { selected, today: money.home?.currentDate ?? '', data: null };

  const today = money.home?.currentDate ?? overview.currentDate;
  const model = computePhoneHomeModel({
    overview,
    today,
    scope: null,
    transactions: [],
    recurring: [],
  });
  const { comparison } = model;
  // The words of Home's line under its figure.
  const comparisonText = !comparison
    ? null
    : comparison.kind === 'same'
      ? t('sameAsMonth', { month: monthName(comparison.prevMonth) })
      : t(
          comparison.samePoint
            ? comparison.kind === 'less'
              ? 'lessThanSamePoint'
              : 'moreThanSamePoint'
            : comparison.kind === 'less'
              ? 'lessThanMonth'
              : 'moreThanMonth',
          {
            amount: formatFigureParts(comparison.delta, overview.currencyCode, { decimals: 0 })
              .text,
            month: monthName(comparison.prevMonth),
          },
        );
  return {
    selected,
    today,
    data: {
      overview,
      spent: model.spent,
      less: comparison?.kind === 'less',
      comparisonText,
      rows: spendingRows(overview.categories, model.refunded, NEUTRAL_MARK_BG),
    },
  };
}

export type MonthData = NonNullable<ReturnType<typeof useMonthSpending>['data']>;
