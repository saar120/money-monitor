import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Columns } from '@/design/Columns';
import { Group, GroupRow } from '@/design/Group';
import { monthName } from '@/design/MonthPill';
import { RollingFigure } from '@/design/RollingFigure';
import { Headline } from '@/explore/Summary';
import { formatMonthShort } from '@/locale-state';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { cashFlowSummary, formatMoney, formatUnsignedMoney, overviewCashFlow } from '@/money';
import { useExploreHistory } from '@/MoneyData';
import { useAppColors } from '@/theme';
import { Cells, ChartPage, RangeSwitch, SectionTitle, styles } from './ChartPage';
import { monthsEndingAt, type Range } from './model.ts';

export function CashFlowPage() {
  const colors = useAppColors();
  const history = useExploreHistory();
  const { months } = history;
  const [range, setRange] = useState<Range>('6');
  const [picked, setPicked] = useState<string>();
  const series = monthsEndingAt(months, months.at(-1)?.month ?? '', range);
  const selected = series.find((item) => item.month === picked) ?? series.at(-1);
  const month = selected?.month ?? '';

  const content = () => {
    if (!selected) return null;
    const { currencyCode, income, spending } = selected;
    const amount = (value: number) => formatUnsignedMoney(value, currencyCode);
    const net = overviewCashFlow(income, spending);
    const previous = months[months.findIndex((item) => item.month === month) - 1];
    const delta = previous ? net - overviewCashFlow(previous.income, previous.spending) : null;
    const summary = cashFlowSummary(series);
    const columns = series.map((item) => ({
      key: item.month,
      label: formatMonthShort(item.month),
      accessibilityLabel: t('monthIncomeSpending', {
        month: monthName(item.month, 'numeric'),
        income: formatUnsignedMoney(item.income, item.currencyCode),
        spending: formatUnsignedMoney(item.spending, item.currencyCode),
      }),
      parts: [{ key: 'income', value: item.income, color: colors.positive }],
      below: [{ key: 'spending', value: item.spending, color: colors.ink }],
    }));
    const value = (text: string, good = false) => (
      <Text style={[own.value, { color: good ? colors.positive : colors.ink }]}>{text}</Text>
    );
    return (
      <>
        <Headline
          align="center"
          good={delta !== null && delta > 0}
          label={t('netInMonth', { month: monthName(month) })}
          note={
            delta === null
              ? t('postedIncomeMinusSpending')
              : t(delta >= 0 ? 'betterThanPreviousMonth' : 'worseThanPreviousMonth', {
                  amount: amount(delta),
                })
          }
        >
          <RollingFigure
            currencyCode={currencyCode}
            sign="always"
            testID="cash-flow-total"
            tone={net > 0 ? 'positive' : 'default'}
            value={net}
          />
        </Headline>
        <View style={styles.row}>
          <Columns
            barTestID="cash-flow-bar"
            columns={columns}
            height={260}
            onSelect={setPicked}
            selected={month}
            testID="cash-flow-scrubber"
            top={amount(Math.max(0, ...series.map((item) => item.income)))}
          />
        </View>
        <Cells
          cells={[
            { label: t('income'), value: amount(income), dot: colors.positive },
            { label: t('spent'), value: amount(spending), dot: colors.ink },
          ]}
        />
        <RangeSwitch onChange={setRange} testID="cash-flow-range" value={range} />

        <SectionTitle title={t('monthsTitle', { count: series.length })} />
        <View style={styles.row}>
          <Group>
            <GroupRow label={t('net')} testID="cash-flow-range-total">
              {value(formatMoney(summary.total, currencyCode), summary.total > 0)}
            </GroupRow>
            <GroupRow label={t('aMonth')} testID="cash-flow-range-average">
              {value(formatMoney(summary.average, currencyCode), summary.average > 0)}
            </GroupRow>
            <GroupRow label={t('income')} value={amount(summary.income)} />
            <GroupRow label={t('spent')} value={amount(summary.spending)} />
          </Group>
        </View>
      </>
    );
  };

  return (
    <ChartPage
      history={history}
      light={{ first: selected ? colors.positive : null }}
      loading={t('loadingCashFlow')}
      testID="cash-flow-screen"
      title={t('cashFlow')}
      unavailable={t('cashFlowHistoryIsUnavailable')}
    >
      {content()}
    </ChartPage>
  );
}

const own = StyleSheet.create({
  value: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
