import Animated, { useReducedMotion } from 'react-native-reanimated';
import { ChartScrubber, RollingAmount } from '@/Motion';
import { t, useLanguage } from '@/localization';
import { currentLocale, formatMonthShort } from '@/locale-state';
import { Text } from '@/LocalizedText';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ConnectionState } from '@/ConnectionState';
import { GlassSegmentedControl } from '@/GlassSegmentedControl';
import { useExploreHistory, useMoneyData } from '@/MoneyData';
import { cashFlowSummary, formatMoney, formatUnsignedMoney, overviewCashFlow } from '@/money';
import type { ExploreMonth } from '@/mobile-api';
import { useAppColors, layout } from '@/theme';

type Range = '3' | '6' | '12';

export default function CashFlowScreen() {
  const colors = useAppColors();
  const { home, status } = useMoneyData();
  const { months, loading, error: historyError, retry: retryHistory } = useExploreHistory();
  if (status !== 'ready' || !home) return <ConnectionState />;
  if (historyError) return <ConnectionState error={historyError} onRetry={retryHistory} />;
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      testID="cash-flow-screen"
    >
      {months.length ? <CashFlowChart months={months} /> : <Loading loading={loading} />}
    </ScrollView>
  );
}

function CashFlowChart({ months }: { months: ExploreMonth[] }) {
  const colors = useAppColors();
  const { language } = useLanguage();
  const reduced = useReducedMotion();
  const [range, setRange] = useState<Range>('6');
  const [selectedMonth, setSelectedMonth] = useState(months.at(-1)!.month);
  const series = months.slice(-Number(range));
  const selected = series.find((month) => month.month === selectedMonth) ?? series.at(-1)!;
  const index = months.findIndex((month) => month.month === selected.month);
  const previous = index > 0 ? months[index - 1] : null;
  const net = overviewCashFlow(selected.income, selected.spending);
  const previousNet = previous ? overviewCashFlow(previous.income, previous.spending) : null;
  const delta = previousNet === null ? null : net - previousNet;
  const max = Math.max(1, ...series.flatMap((month) => [month.income, month.spending]));
  const summary = cashFlowSummary(series);
  const rangeLabel = t('monthCount', { count: series.length });

  return (
    <>
      <GlassSegmentedControl
        compact
        onChange={setRange}
        options={[
          { label: t('message3M'), value: '3' },
          { label: t('message6M'), value: '6' },
          { label: t('message1Y'), value: '12' },
        ]}
        testID="cash-flow-range"
        value={range}
      />

      <Text style={[layout.figureLabel, styles.month, { color: colors.secondary }]}>
        {monthTitle(selected.month)}
      </Text>
      <RollingAmount
        style={[layout.figure, { color: net >= 0 ? colors.positive : colors.danger }]}
        value={formatMoney(net, selected.currencyCode)}
        testID="cash-flow-total"
      />
      <Text style={[styles.delta, { color: colors.secondary }]}>
        {delta === null
          ? t('postedIncomeMinusSpending')
          : t(delta >= 0 ? 'betterThanPreviousMonth' : 'worseThanPreviousMonth', {
              amount: formatUnsignedMoney(Math.abs(delta), selected.currencyCode),
            })}
      </Text>

      <View
        style={[
          layout.surface,
          styles.chartSurface,
          { backgroundColor: colors.surface, borderColor: colors.separator },
        ]}
      >
        <ChartScrubber
          style={styles.chart}
          label={t('monthIncomeSpending', {
            month: monthTitle(selected.month),
            income: formatUnsignedMoney(selected.income, selected.currencyCode),
            spending: formatUnsignedMoney(selected.spending, selected.currencyCode),
          })}
          count={series.length}
          selectedIndex={series.indexOf(selected)}
          onSelect={(index) => {
            const next = series[index];
            if (next) setSelectedMonth(next.month);
          }}
          testID="cash-flow-scrubber"
        >
          {series.map((month) => (
            <Pressable
              accessibilityLabel={t('monthIncomeSpending', {
                month: monthTitle(month.month),
                income: formatUnsignedMoney(month.income, month.currencyCode),
                spending: formatUnsignedMoney(month.spending, month.currencyCode),
              })}
              accessibilityRole="button"
              key={month.month}
              onPress={() => setSelectedMonth(month.month)}
              style={styles.group}
            >
              <View style={[styles.pair, language === 'he' && { direction: 'rtl' }]}>
                <Animated.View
                  style={[
                    styles.bar,
                    {
                      backgroundColor: colors.accent,
                      height: Math.max(0, (month.income / max) * 166),
                      opacity: selected.month === month.month ? 1 : 0.45,
                      transitionProperty: 'opacity',
                      transitionDuration: reduced ? 0 : 100,
                    },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.bar,
                    {
                      backgroundColor: colors.chartSecondary,
                      height: Math.max(0, (month.spending / max) * 166),
                      opacity: selected.month === month.month ? 1 : 0.45,
                      transitionProperty: 'opacity',
                      transitionDuration: reduced ? 0 : 100,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.monthLabel,
                  { color: selected.month === month.month ? colors.text : colors.secondary },
                ]}
              >
                {formatMonthShort(month.month)}
              </Text>
            </Pressable>
          ))}
        </ChartScrubber>
      </View>
      <View style={styles.breakdown}>
        <Value
          color={colors.accent}
          label={t('postedIncome')}
          value={formatUnsignedMoney(selected.income, selected.currencyCode)}
        />
        <Value
          color={colors.chartSecondary}
          label={t('postedSpending')}
          value={formatUnsignedMoney(selected.spending, selected.currencyCode)}
        />
      </View>

      <Text style={[layout.sectionTitle, { color: colors.text }]}>
        {t('rangeSummary', { range: rangeLabel })}
      </Text>
      <View>
        <SummaryRow
          label={t('netCashFlow')}
          testID="cash-flow-range-total"
          value={formatMoney(summary.total, selected.currencyCode)}
          valueColor={summary.total >= 0 ? colors.positive : colors.danger}
        />
        <SummaryRow
          label={t('monthlyAverage')}
          testID="cash-flow-range-average"
          value={formatMoney(summary.average, selected.currencyCode)}
          valueColor={summary.average >= 0 ? colors.positive : colors.danger}
        />
        <SummaryRow
          label={t('totalIncome')}
          value={formatUnsignedMoney(summary.income, selected.currencyCode)}
        />
        <SummaryRow
          label={t('totalSpending')}
          value={formatUnsignedMoney(summary.spending, selected.currencyCode)}
        />
      </View>
    </>
  );
}

function SummaryRow({
  label,
  testID,
  value,
  valueColor,
}: {
  label: string;
  testID?: string;
  value: string;
  valueColor?: string;
}) {
  const colors = useAppColors();
  return (
    <View style={styles.summaryRow} testID={testID}>
      <Text style={[styles.summaryLabel, { color: colors.secondary }]}>{label}</Text>
      <Text
        allowFontScaling={false}
        style={[styles.summaryValue, { color: valueColor ?? colors.text }]}
      >
        {value}
      </Text>
    </View>
  );
}

/** Names a bar colour and gives its amount, so the chart needs no separate legend. */
function Value({ color, label, value }: { color: string; label: string; value: string }) {
  const colors = useAppColors();
  return (
    <View>
      <View style={styles.legendItem}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={[styles.valueLabel, { color: colors.secondary }]}>{label}</Text>
      </View>
      <Text allowFontScaling={false} style={[styles.value, { color: colors.text }]}>
        {value}
      </Text>
    </View>
  );
}

function Loading({ loading }: { loading: boolean }) {
  const colors = useAppColors();
  return (
    <View style={styles.loading}>
      {loading ? <ActivityIndicator color={colors.accent} /> : null}
      <Text style={[styles.loadingText, { color: colors.secondary }]}>
        {loading ? t('loadingCashFlow') : t('cashFlowHistoryIsUnavailable')}
      </Text>
    </View>
  );
}

function monthTitle(month: string) {
  return new Intl.DateTimeFormat(currentLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T12:00:00Z`));
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  month: { marginTop: 24 },
  delta: { marginTop: 4, fontSize: 14, lineHeight: 20 },
  chartSurface: { marginTop: 22 },
  chart: {
    height: 218,
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 7,
  },
  group: { flex: 1, height: 218, alignItems: 'center', justifyContent: 'flex-end' },
  pair: { height: 172, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { minWidth: 6, maxWidth: 16, flex: 1, borderRadius: 4 },
  monthLabel: { marginTop: 8, fontSize: 10.5, fontWeight: '600' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  breakdown: { marginTop: 18, flexDirection: 'row', gap: 40 },
  valueLabel: { fontSize: 13 },
  value: {
    marginTop: 3,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  summaryRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  summaryLabel: { fontSize: 15 },
  summaryValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  loading: { minHeight: 260, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontSize: 14 },
});
