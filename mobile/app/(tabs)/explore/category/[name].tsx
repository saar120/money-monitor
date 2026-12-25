import Animated, { useReducedMotion } from 'react-native-reanimated';
import { ChartScrubber, MonthSwipe, MotionRow, RollingAmount } from '@/Motion';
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
import { useAppColors, layout } from '@/theme';
import { ListRow } from '@/ListRow';
import { CategoryMark } from '@/CategoryMark';
import { MerchantMark } from '@/MerchantMark';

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

  const change = (value: number) => (
    <Text
      maxFontSizeMultiplier={1.4}
      style={[styles.rowDelta, { color: value > 0 ? colors.warning : colors.positive }]}
    >
      {formatSpendingChange(value, snapshot.currencyCode)}
    </Text>
  );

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
            <CategoryMark name={name} color={category.color} />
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
        <RollingAmount
          style={[layout.figure, styles.amount, { color: colors.text }]}
          value={total.amount}
        />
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
        style={[
          layout.surface,
          styles.chart,
          { backgroundColor: colors.surface, borderColor: colors.separator },
        ]}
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

      <View style={styles.stats}>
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
        />
      </View>

      <Text style={[layout.sectionTitle, { color: colors.text }]}>{t('topMerchants')}</Text>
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
              style={({ pressed }) => ({ opacity: pressed ? 0.68 : 1 })}
            >
              <ListRow
                mark={<MerchantMark name={merchant.name} size={36} />}
                title={merchant.name}
                detail={`${merchantTotal.label} · ${t('transactionCount', { count: merchant.count })}`}
                amount={merchantTotal.amount}
                amountDetail={change(merchantDelta)}
              />
            </Pressable>
          );
        })
      ) : Math.abs(merchantRemainder) < 1 ? (
        <Text style={[styles.empty, { color: colors.secondary }]}>
          {t('noMerchantComparisonForThisMonth')}
        </Text>
      ) : null}
      {Math.abs(merchantRemainder) >= 1 ? (
        <ListRow
          title={t('otherMerchants')}
          detail={t('combinedChange')}
          amount={formatSpendingChange(merchantRemainder, snapshot.currencyCode)}
          amountColor={merchantRemainder > 0 ? colors.warning : colors.positive}
        />
      ) : null}

      <Text style={[layout.sectionTitle, { color: colors.text }]}>{t('transactions')}</Text>
      {matching.length ? (
        matching.map((transaction) => (
          <MotionRow key={transaction.id}>
            <Pressable
              accessibilityHint={t('opensTransactionDetails')}
              accessibilityRole="button"
              onPress={() => router.push(`/transaction/${transaction.id}`)}
            >
              <ListRow
                mark={<MerchantMark name={transaction.merchant} size={36} />}
                title={transaction.merchant}
                detail={`${new Intl.DateTimeFormat(currentLocale(), { month: 'short', day: 'numeric' }).format(new Date(transaction.occurredAt))} · ${transaction.account}`}
                amount={formatMoney(
                  transaction.amount,
                  transaction.currencyCode ?? snapshot.currencyCode,
                  true,
                )}
              />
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

function StatRow({ label, value }: { label: string; value: string }) {
  const colors = useAppColors();
  return (
    <View style={styles.statRow}>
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
  identityName: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  amount: { marginTop: 18 },
  totalLabel: { marginTop: 3, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  summary: { marginTop: 4, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  rangeRow: { marginTop: 22, alignItems: 'center' },
  chart: { height: 198, marginTop: 14, direction: 'ltr', flexDirection: 'row', gap: 9 },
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
  stats: { marginTop: 14 },
  statRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  statLabel: { fontSize: 15 },
  statValue: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rowDelta: { fontSize: 13, lineHeight: 18, fontWeight: '500', fontVariant: ['tabular-nums'] },
  empty: { marginTop: 10, fontSize: 14, lineHeight: 20 },
});
