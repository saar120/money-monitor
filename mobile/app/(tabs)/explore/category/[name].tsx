import Animated, { useReducedMotion } from 'react-native-reanimated';
import { ChartScrubber, MonthSwipe, MotionRow, RollingAmount } from '@/Motion';
import { DirectionalChevron } from '@/DirectionalChevron';
import { categoryLabel } from '@/translations';
import { t } from '@/localization';
import { currentLocale, formatMonthShort } from '@/locale-state';
import { Text } from '@/LocalizedText';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ConnectionState } from '@/ConnectionState';
import { GlassSegmentedControl } from '@/GlassSegmentedControl';
import { MonthPicker } from '@/MonthPicker';
import { useActivityTransactions, useExploreHistory, useMoneyData } from '@/MoneyData';
import {
  categoryTransactions,
  formatCompactNumber,
  formatMoney,
  formatSpendingChange,
  formatSpendingComparison,
  formatUnsignedMoney,
  niceChartMaximum,
  spendingTotal,
} from '@/money';
import type { ExploreMonth } from '@/mobile-api';
import { useAppColors } from '@/theme';

export default function CategoryScreen() {
  const colors = useAppColors();
  const { name, month } = useLocalSearchParams<{ name: string; month?: string }>();
  const { home, status } = useMoneyData();
  const { months, loading, error: historyError, retry: retryHistory } = useExploreHistory(month);
  if (status !== 'ready' || !home) return <ConnectionState />;
  if (historyError) return <ConnectionState error={historyError} onRetry={retryHistory} />;
  return (
    <>
      {months.length ? (
        <CategoryContent initialMonth={month} months={months} name={name} />
      ) : (
        <View style={[styles.loading, { backgroundColor: colors.background }]}>
          {loading ? <ActivityIndicator color={colors.accent} /> : null}
          <Text style={[styles.empty, { color: colors.secondary }]}>
            {loading ? t('loadingCategoryHistory') : t('categoryHistoryIsUnavailable')}
          </Text>
        </View>
      )}
    </>
  );
}

function CategoryContent({
  initialMonth,
  months,
  name,
}: {
  initialMonth?: string;
  months: ExploreMonth[];
  name: string;
}) {
  const colors = useAppColors();
  const reduced = useReducedMotion();
  const fallback = months.at(-1)!;
  const [range, setRange] = useState<'3' | '6' | '12'>('6');
  const [month, setMonth] = useState(
    months.some((item) => item.month === initialMonth) ? initialMonth! : fallback.month,
  );
  const [windowEndMonth, setWindowEndMonth] = useState(month);
  const snapshot = months.find((item) => item.month === month) ?? fallback;
  const category = snapshot.categories.find((item) => item.name === name);
  const criteria = useMemo(
    () => ({
      category: name,
      startDate: `${snapshot.month}-01`,
      endDate: endOfMonth(snapshot.month),
    }),
    [name, snapshot.month],
  );
  const { transactions } = useActivityTransactions('', 'all', criteria);
  if (!category) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.text }}>
          {t('noCategorySpending', { name: categoryLabel(name) })}
        </Text>
        <View style={styles.navigatorMissing}>
          <MonthPicker
            month={snapshot.month}
            months={months.map((item) => item.month)}
            onSelect={setMonth}
          />
        </View>
      </View>
    );
  }

  const delta = category.spent - category.previous;
  const merchants = snapshot.merchants
    .filter((merchant) => merchant.category === category.name)
    .sort((a, b) => b.current - b.previous - (a.current - a.previous));
  const merchantRemainder =
    delta - merchants.reduce((total, merchant) => total + merchant.current - merchant.previous, 0);
  const matching = categoryTransactions(transactions, category.name);
  const selectedIndex = months.findIndex((item) => item.month === windowEndMonth);
  const historyMonths = months.slice(
    Math.max(0, selectedIndex - Number(range) + 1),
    selectedIndex + 1,
  );
  const history = historyMonths.map((item) => ({
    month: item.month,
    total: item.categories.find((candidate) => candidate.name === name)?.spent ?? 0,
  }));
  const chartMaximum = Math.max(1, ...history.map((item) => item.total));
  const axisMaximum = niceChartMaximum(chartMaximum, 3);
  const ticks = Array.from({ length: 4 }, (_, index) => axisMaximum - (axisMaximum / 3) * index);
  const total = spendingTotal(category.spent, snapshot.currencyCode);
  const average = history.reduce((sum, item) => sum + item.total, 0) / Math.max(history.length, 1);
  const highestIndex = history.reduce(
    (best, item, index) => (item.total > history[best]!.total ? index : best),
    0,
  );
  const lowestIndex = history.reduce(
    (best, item, index) => (item.total < history[best]!.total ? index : best),
    0,
  );
  const percentOfSpending = snapshot.spending
    ? Math.round((category.spent / snapshot.spending) * 100)
    : 0;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      testID="category-detail"
    >
      <MonthSwipe
        month={snapshot.month}
        months={months.map((item) => item.month)}
        onSelect={(next) => {
          setMonth(next);
          setWindowEndMonth(next);
        }}
        testID="category-month-swipe"
      >
        <View style={styles.contextRow}>
          <View style={styles.identity}>
            <View style={[styles.identityMark, { backgroundColor: category.color }]} />
            <Text numberOfLines={1} style={[styles.identityName, { color: colors.text }]}>
              {categoryLabel(name)}
            </Text>
          </View>
          <MonthPicker
            month={snapshot.month}
            months={months.map((item) => item.month)}
            onSelect={(selectedMonth) => {
              setMonth(selectedMonth);
              setWindowEndMonth(selectedMonth);
            }}
            testID="category-month-picker"
          />
        </View>
        <RollingAmount style={[styles.amount, { color: colors.text }]} value={total.amount} />
        <Text style={[styles.totalLabel, { color: colors.secondary }]}>
          {t('spendingShare', { percent: percentOfSpending, label: total.label.toLowerCase() })}
        </Text>
        <Text style={[styles.summary, { color: delta > 0 ? colors.warning : colors.positive }]}>
          {delta === 0
            ? t('unchangedFromLastMonth')
            : formatSpendingComparison(delta, snapshot.currencyCode)}
        </Text>
      </MonthSwipe>
      <View style={styles.rangeRow}>
        <GlassSegmentedControl
          compact
          onChange={setRange}
          options={[
            { label: t('message3M'), value: '3' },
            { label: t('message6M'), value: '6' },
            { label: t('message1Y'), value: '12' },
          ]}
          testID="category-range"
          value={range}
        />
      </View>

      <View
        style={styles.chart}
        accessibilityLabel={t('spendingTrendMonths', {
          name: categoryLabel(name),
          count: range,
        })}
      >
        <View style={styles.chartAxis}>
          {ticks.map((tick) => (
            <Text
              allowFontScaling={false}
              key={tick}
              style={[styles.chartAxisLabel, { color: colors.tertiary }]}
            >
              {formatCompactNumber(tick)}
            </Text>
          ))}
        </View>
        <View style={styles.chartPlot}>
          <View pointerEvents="none" style={styles.chartGuides}>
            {ticks.map((tick) => (
              <View key={tick} style={[styles.chartGuide, { backgroundColor: colors.separator }]} />
            ))}
          </View>
          <ChartScrubber
            style={styles.chartBars}
            count={history.length}
            selectedIndex={history.findIndex((item) => item.month === month)}
            onSelect={(index) => {
              const next = history[index];
              if (next) setMonth(next.month);
            }}
            label={`${categoryLabel(name)}, ${formatMonthShort(snapshot.month)}, ${total.amount}`}
            testID="category-history-scrubber"
          >
            {historyMonths.map((item, index) => {
              const selected = item.month === snapshot.month;
              const value = history[index]!.total;
              return (
                <Pressable
                  accessibilityLabel={`${formatMonthShort(item.month)}, ${formatUnsignedMoney(value, snapshot.currencyCode)}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={item.month}
                  onPress={() => setMonth(item.month)}
                  style={({ pressed }) => [styles.chartGroup, { opacity: pressed ? 0.68 : 1 }]}
                  testID={`category-bar-${item.month}`}
                >
                  <View style={styles.chartTrack}>
                    <Animated.View
                      style={[
                        styles.chartBar,
                        {
                          backgroundColor: category.color,
                          height: Math.max(0, (value / axisMaximum) * 142),
                          opacity: selected ? 1 : 0.38,
                          transitionProperty: 'opacity',
                          transitionDuration: reduced ? 0 : 100,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[
                      styles.chartLabel,
                      { color: selected ? colors.text : colors.secondary },
                    ]}
                  >
                    {formatMonthShort(item.month)}
                  </Text>
                </Pressable>
              );
            })}
          </ChartScrubber>
        </View>
      </View>

      <View style={[styles.stats, { backgroundColor: colors.surfaceSoft }]}>
        <StatRow
          label={t('monthlyAverage')}
          value={formatUnsignedMoney(average, snapshot.currencyCode)}
        />
        <StatRow
          label={t('highestMonth')}
          value={`${formatUnsignedMoney(history[highestIndex]!.total, snapshot.currencyCode)} (${formatMonthShort(historyMonths[highestIndex]!.month)})`}
        />
        <StatRow
          label={t('lowestMonth')}
          value={`${formatUnsignedMoney(history[lowestIndex]!.total, snapshot.currencyCode)} (${formatMonthShort(historyMonths[lowestIndex]!.month)})`}
          last
        />
      </View>

      <Text style={[styles.title, { color: colors.text }]}>{t('topMerchants')}</Text>
      {merchants.length ? (
        merchants.map((merchant) => {
          const merchantDelta = merchant.current - merchant.previous;
          const merchantTotal = spendingTotal(merchant.current, snapshot.currencyCode);
          return (
            <Pressable
              accessibilityHint={t('opensMerchantDetails', { name: merchant.name })}
              accessibilityRole="button"
              key={merchant.name}
              testID={`category-merchant-${merchant.name}`}
              onPress={() =>
                router.push({
                  pathname: '/merchant/[name]',
                  params: { name: merchant.name, month: snapshot.month },
                })
              }
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: colors.separator, opacity: pressed ? 0.68 : 1 },
              ]}
            >
              <View style={styles.rowText}>
                <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.text }]}>
                  {merchant.name}
                </Text>
                <Text style={[styles.rowMeta, { color: colors.secondary }]}>
                  {merchantTotal.amount} {merchantTotal.label.toLowerCase()} ·{' '}
                  {t('transactionCount', { count: merchant.count })}
                </Text>
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.rowDelta,
                    { color: merchantDelta > 0 ? colors.warning : colors.positive },
                  ]}
                >
                  {formatSpendingChange(merchantDelta, snapshot.currencyCode)}
                </Text>
              </View>
              <DirectionalChevron direction="forward" size={11} tintColor={colors.tertiary} />
            </Pressable>
          );
        })
      ) : Math.abs(merchantRemainder) < 1 ? (
        <Text style={[styles.empty, { color: colors.secondary }]}>
          {t('noMerchantComparisonForThisMonth')}
        </Text>
      ) : null}
      {Math.abs(merchantRemainder) >= 1 ? (
        <View style={[styles.row, { borderBottomColor: colors.separator }]}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>{t('otherMerchants')}</Text>
            <Text style={[styles.rowMeta, { color: colors.secondary }]}>{t('combinedChange')}</Text>
            <Text
              allowFontScaling={false}
              style={[
                styles.rowDelta,
                { color: merchantRemainder > 0 ? colors.warning : colors.positive },
              ]}
            >
              {formatSpendingChange(merchantRemainder, snapshot.currencyCode)}
            </Text>
          </View>
        </View>
      ) : null}

      <Text style={[styles.title, { color: colors.text }]}>{t('transactions')}</Text>
      {matching.length ? (
        matching.map((transaction) => (
          <MotionRow key={transaction.id}>
            <Pressable
              accessibilityHint={t('opensTransactionDetails')}
              accessibilityRole="button"
              onPress={() => router.push(`/transaction/${transaction.id}`)}
              style={[styles.transaction, { borderBottomColor: colors.separator }]}
            >
              <View style={styles.rowText}>
                <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.text }]}>
                  {transaction.merchant}
                </Text>
                <Text style={[styles.rowMeta, { color: colors.secondary }]}>
                  {new Intl.DateTimeFormat(currentLocale(), {
                    month: 'short',
                    day: 'numeric',
                  }).format(new Date(transaction.occurredAt))}{' '}
                  · {transaction.account}
                </Text>
              </View>
              <Text
                allowFontScaling={false}
                style={[styles.transactionAmount, { color: colors.text }]}
              >
                {formatMoney(
                  transaction.amount,
                  transaction.currencyCode ?? snapshot.currencyCode,
                  true,
                )}
              </Text>
            </Pressable>
          </MotionRow>
        ))
      ) : (
        <Text style={[styles.empty, { color: colors.secondary }]}>
          {t('noMatchingTransactionsInThisMonth')}
        </Text>
      )}
    </ScrollView>
  );
}

function StatRow({ label, last = false, value }: { label: string; last?: boolean; value: string }) {
  const colors = useAppColors();
  return (
    <View
      style={[
        styles.statRow,
        {
          borderBottomColor: colors.separator,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <Text style={[styles.statLabel, { color: colors.secondary }]}>{label}</Text>
      <Text allowFontScaling={false} style={[styles.statValue, { color: colors.text }]}>
        {value}
      </Text>
    </View>
  );
}

function endOfMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);
  const day = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  navigatorMissing: { alignSelf: 'stretch', marginTop: 20 },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  identity: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  identityMark: { width: 10, height: 36, borderRadius: 5 },
  identityName: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  amount: {
    marginTop: 22,
    fontSize: 42,
    lineHeight: 49,
    fontWeight: '700',
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  totalLabel: { marginTop: 3, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  summary: { marginTop: 6, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  rangeRow: { marginTop: 22, alignItems: 'center' },
  chart: { height: 166, marginTop: 18, direction: 'ltr', flexDirection: 'row', gap: 9 },
  chartAxis: {
    width: 28,
    height: 153,
    marginTop: -5.5,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  chartAxisLabel: { fontSize: 9.5, lineHeight: 11, fontVariant: ['tabular-nums'] },
  chartPlot: { flex: 1, height: 166 },
  chartGuides: {
    position: 'absolute',
    top: 0,
    right: 0,
    height: 142,
    left: 0,
    justifyContent: 'space-between',
  },
  chartGuide: { width: '100%', height: StyleSheet.hairlineWidth },
  chartBars: {
    flex: 1,
    paddingHorizontal: 8,
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  chartGroup: {
    flex: 1,
    minWidth: 0,
    height: 166,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  chartTrack: { width: '100%', height: 142, alignItems: 'center', justifyContent: 'flex-end' },
  chartBar: { width: '62%', minWidth: 10, maxWidth: 38, borderRadius: 5 },
  chartLabel: {
    marginTop: 8,
    textAlign: 'center',
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '600',
  },
  stats: { marginTop: 20, paddingHorizontal: 14, borderRadius: 16 },
  statRow: {
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  statLabel: { fontSize: 12.5 },
  statValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  title: { marginTop: 34, marginBottom: 8, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  row: {
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  rowMeta: { marginTop: 3, fontSize: 12.5, lineHeight: 17 },
  rowDelta: { marginTop: 5, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  empty: { marginTop: 10, fontSize: 14, lineHeight: 20 },
  transaction: {
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  transactionAmount: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
