import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Columns } from '@/design/Columns';
import { DetailLink } from '@/DetailLink';
import { Mark } from '@/design/Mark';
import { monthName } from '@/design/MonthPill';
import { RollingFigure } from '@/design/RollingFigure';
import { NEUTRAL_MARK_BG, solid } from '@/design/tokens';
import { spendingRows } from '@/explore/model';
import { rowHref } from '@/explore/Ranking';
import { Headline } from '@/explore/Summary';
import { comparisonWords, categoryName } from '@/explore/useMonthSpending';
import { ListRow } from '@/ListRow';
import { formatMonthShort } from '@/locale-state';
import { t } from '@/localization';
import { formatUnsignedMoney, monthlyCategoryNames, monthlyCategorySpending } from '@/money';
import { useExploreHistory, useMoneyData } from '@/MoneyData';
import { useAppColors } from '@/theme';
import { ChartPage, Message, MonthRows, RangeSwitch, styles } from './ChartPage';
import {
  compareMonths,
  monthsEndingAt,
  refundedAmount,
  stackedParts,
  type Range,
} from './model.ts';

export function MonthlyPage() {
  const colors = useAppColors();
  const { month: asked } = useLocalSearchParams<{ month?: string }>();
  const { home } = useMoneyData();
  const history = useExploreHistory(asked);
  const { months } = history;
  const [chosenRange, setRange] = useState<Range>();
  const [picked, setPicked] = useState(asked);
  // A month older than six opens the year, so that it is in the chart.
  const askedIndex = months.findIndex((item) => item.month === asked);
  const range = chosenRange ?? (askedIndex >= 0 && askedIndex < months.length - 6 ? '12' : '6');
  const series = monthsEndingAt(months, months.at(-1)?.month ?? '', range);
  const selected = series.find((item) => item.month === picked) ?? series.at(-1);
  const month = selected?.month ?? '';
  const order = monthlyCategoryNames(series);

  const columns = series.map((item) => ({
    key: item.month,
    label: formatMonthShort(item.month),
    accessibilityLabel: `${monthName(item.month, 'numeric')}, ${formatUnsignedMoney(item.spending, item.currencyCode)}`,
    parts: stackedParts(item.categories, order, NEUTRAL_MARK_BG).map((part) => ({
      ...part,
      color: solid(part.color),
    })),
  }));

  const content = () => {
    if (!selected) return null;
    const { currencyCode, spending } = selected;
    // The current month is compared with the same days of the last one, as on Home.
    const current = month === home?.currentDate.slice(0, 7);
    const previous = current
      ? home?.previousSpent
      : months[months.findIndex((item) => item.month === month) - 1]?.spending;
    const comparison = compareMonths(spending, previous || null, month, current);
    const rows = spendingRows(
      selected.categories,
      refundedAmount(spending, selected.categories),
      NEUTRAL_MARK_BG,
    );
    return (
      <>
        <Headline
          align="center"
          good={comparison?.kind === 'less'}
          label={t('spentInMonth', { month: monthName(month) })}
          note={comparisonWords(comparison, currencyCode)}
        >
          <RollingFigure
            currencyCode={currencyCode}
            sign="never"
            testID="monthly-selected-total"
            value={spending}
          />
        </Headline>
        <View
          accessibilityLabel={t('monthlyNetCategorySpendingChartNetReceiptsExcluded')}
          style={styles.row}
        >
          <Columns
            barTestID="monthly-bar"
            columns={columns}
            height={280}
            onSelect={setPicked}
            selected={month}
            testID="monthly-scrubber"
            top={formatUnsignedMoney(
              Math.max(0, ...series.map(monthlyCategorySpending)),
              currencyCode,
            )}
          />
        </View>
        <RangeSwitch
          onChange={(next) => {
            setRange(next);
            setPicked(months.at(-1)?.month);
          }}
          testID="monthly-range"
          value={range}
        />
        <MonthRows month={month}>
          {rows.some((row) => row.kind === 'received') ? (
            <Message>
              {t('netCategorySpendingNetReceiptsAreExcludedFromTheChartAndListedBelow')}
            </Message>
          ) : null}
          {rows.map((row) => {
            const refunded = row.kind === 'refunded';
            const name = refunded ? t('refunded') : categoryName(row.name);
            const amount = formatUnsignedMoney(row.value, currencyCode);
            const detail =
              row.kind === 'received'
                ? t('netReceived')
                : spending > 0
                  ? `${Math.round((row.value / spending) * 100)}%`
                  : undefined;
            return (
              <DetailLink
                accessibilityHint={t('opensDetailsForMonth', { name, month: monthName(month) })}
                accessibilityLabel={[name, amount, detail].filter(Boolean).join(', ')}
                href={rowHref(row, month, home?.currentDate ?? '')}
                key={row.name}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.press }]}
                testID={`monthly-category-${row.name}`}
              >
                <ListRow
                  amount={amount}
                  detail={detail}
                  mark={
                    <Mark
                      category={refunded ? 'transfer' : row.name}
                      categoryColor={row.color}
                      name={name}
                      size={42}
                    />
                  }
                  title={name}
                />
              </DetailLink>
            );
          })}
        </MonthRows>
      </>
    );
  };

  const lit = columns.find((column) => column.key === month)?.parts;
  const largest = [...(lit ?? [])]
    .filter((part) => part.key !== 'other')
    .sort((a, b) => b.value - a.value);

  return (
    <ChartPage
      history={history}
      light={{ first: largest[0]?.color, second: largest[1]?.color }}
      loading={t('loadingMonthlyComparison')}
      testID="monthly-comparison-screen"
      title={t('monthlySpending')}
      unavailable={t('noMonthlyDataAvailable')}
    >
      {content()}
    </ChartPage>
  );
}
