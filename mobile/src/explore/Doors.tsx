import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { I18nManager, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useCategoryColor } from '@/activity/category-colors';
import { bySpent } from '@/budgets/layers.ts';
import { isolate, wholeAmount } from '@/budgets/format';
import { budgetHeadline } from '@/design/home-model';
import { Sticker } from '@/design/Mark';
import { LARGE_TEXT } from '@/ListRow';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { formatMoney, formatUnsignedMoney, overviewCashFlow } from '@/money';
import { useExploreHistory } from '@/MoneyData';
import { monthView } from '@/subscriptions/model.ts';
import { useSubscriptions } from '@/subscriptions/SubscriptionsProvider';
import { useAppColors } from '@/theme';
import type { MonthData } from './useMonthSpending';

/** One tile per page under Explore: its name, one figure and a small picture of its data. */
export function Doors({ data, today }: { data: MonthData; today: string }) {
  const colors = useAppColors();
  const categoryColor = useCategoryColor();
  const { overview, rows } = data;
  const { currencyCode, monthKey } = overview;
  const params = { month: monthKey };

  const history = useExploreHistory(monthKey)
    .months.filter((item) => item.month <= monthKey)
    .slice(-6);
  const budgets = bySpent(overview.budgets);
  const left = budgets.length ? budgetHeadline(budgets, monthKey, today).left : null;
  const categories = rows.filter((row) => row.kind === 'category');

  const subscriptions = useSubscriptions().result;
  const view = subscriptions
    ? monthView(subscriptions.payments, subscriptions.asOfDate.slice(0, 7), subscriptions.asOfDate)
    : null;
  const coming = [...(view?.coming ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const toCome =
    view?.headline.kind === 'remaining'
      ? (view.headline.totals.find((total) => total.currencyCode === 'ILS') ??
        view.headline.totals[0])
      : undefined;

  return (
    <View style={styles.doors}>
      <Door
        hint={t('recentShapeMerchantsAndTransactions')}
        href={{ pathname: '/explore/categories', params }}
        figure={categories.length ? String(categories.length) : undefined}
        testID="explore-card-categories"
        title={t('categories')}
      >
        <View style={styles.tiles}>
          {categories.slice(0, 6).map((row) => (
            <View key={row.name} style={[styles.tile, { backgroundColor: row.color }]} />
          ))}
        </View>
      </Door>
      <Door
        hint={t('howTheSpendingMixChangesOverTime')}
        href={{ pathname: '/explore/monthly-comparison', params }}
        testID="explore-card-monthly"
        title={t('monthlySpending')}
      >
        <Columns
          values={history.map((item) => item.spending)}
          colors={history.map((item) => (item.month === monthKey ? colors.ink : colors.ghost))}
        />
      </Door>
      <Door
        hint={t('progressAgainstThePlansFromYourMac')}
        href={{ pathname: '/explore/budgets', params }}
        figure={
          left === null
            ? undefined
            : t(left < 0 ? 'amountOver' : 'amountLeft', {
                amount: isolate(wholeAmount(left, currencyCode).text),
              })
        }
        testID="explore-card-budgets"
        title={t('budgets')}
      >
        <View>
          {budgets.slice(-3).map((budget, i) => {
            const category = budget.categoryNames?.[0] ?? budget.name;
            return (
              <View
                key={budget.name}
                style={[
                  styles.layer,
                  { backgroundColor: categoryColor(category), marginTop: i ? -5 : 0 },
                ]}
              />
            );
          })}
        </View>
      </Door>
      <Door
        hint={t('postedIncomeComparedWithSpending')}
        href="/explore/cash-flow"
        figure={formatMoney(overviewCashFlow(overview.income, overview.spent), currencyCode)}
        testID="explore-card-cash-flow"
        title={t('cashFlow')}
      >
        <Flow income={overview.income} spending={overview.spent} />
      </Door>
      <Door
        hint={t('membershipsAndServiceBills')}
        href="/explore/recurring-payments"
        figure={
          toCome
            ? t('amountToCome', {
                amount: isolate(wholeAmount(toCome.amount, toCome.currencyCode).text),
              })
            : undefined
        }
        testID="explore-card-recurring"
        title={t('subscriptions')}
      >
        <View style={styles.fan}>
          {coming.slice(0, 3).map(({ payment, date }, i) => (
            <Sticker
              key={`${payment.accountId}:${payment.merchantKey}:${date}`}
              category={payment.category}
              categoryColor={categoryColor(payment.category ?? '')}
              flat
              name={payment.name}
              size={28}
              surface="canvas"
              style={{ marginStart: i ? -8 : 0 }}
              tilt={i % 2 ? 6 : -6}
            />
          ))}
        </View>
      </Door>
      <Door
        hint={t('balanceHistoryAndAssetComposition')}
        href="/net-worth"
        figure={formatUnsignedMoney(overview.netWorth, currencyCode)}
        testID="explore-card-net-worth"
        title={t('netWorth')}
      >
        <Line values={overview.netWorthHistory.map((point) => point.total)} color={colors.ink} />
      </Door>
    </View>
  );
}

function Door({
  title,
  figure,
  hint,
  href,
  testID,
  children,
}: {
  title: string;
  figure?: string;
  hint: string;
  href: Href;
  testID: string;
  children: ReactNode;
}) {
  const colors = useAppColors();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  return (
    <Pressable
      accessibilityHint={hint}
      accessibilityLabel={figure ? `${title}, ${figure}` : title}
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.door,
        large ? styles.wide : styles.half,
        { backgroundColor: colors.fill, transform: [{ scale: pressed ? 0.985 : 1 }] },
      ]}
      testID={testID}
    >
      <Text maxFontSizeMultiplier={1.4} style={[styles.name, { color: colors.ink }]}>
        {title}
      </Text>
      {figure ? (
        <Text
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.4}
          numberOfLines={1}
          style={[styles.figure, { color: colors.ink }]}
        >
          {figure}
        </Text>
      ) : null}
      <View pointerEvents="none" style={styles.picture}>
        {children}
      </View>
    </Pressable>
  );
}

function Columns({ values, colors }: { values: number[]; colors: string[] }) {
  const largest = Math.max(1, ...values);
  return (
    <View style={styles.columns}>
      {values.map((value, i) => (
        <View
          key={i}
          style={[
            styles.column,
            { backgroundColor: colors[i], height: Math.max(2, (34 * value) / largest) },
          ]}
        />
      ))}
    </View>
  );
}

/** Income up and spending down from one base line. */
function Flow({ income, spending }: { income: number; spending: number }) {
  const colors = useAppColors();
  const largest = Math.max(1, income, spending);
  const height = (value: number) => Math.max(0, (18 * value) / largest);
  return (
    <View style={styles.flow}>
      <View
        style={[
          styles.bar,
          { bottom: 18, start: 6, height: height(income), backgroundColor: colors.ink },
        ]}
      />
      <View
        style={[
          styles.bar,
          { top: 19, end: 6, height: height(spending), backgroundColor: colors.ghost },
        ]}
      />
      <View style={[styles.base, { backgroundColor: colors.faint }]} />
    </View>
  );
}

function Line({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const width = 68;
  const height = 30;
  const min = Math.min(...values);
  const span = Math.max(1, Math.max(...values) - min);
  const path = Skia.PathBuilder.Make();
  values.forEach((value, i) => {
    const step = (i / (values.length - 1)) * (width - 4) + 2;
    const x = I18nManager.isRTL ? width - step : step;
    const y = height - 2 - ((value - min) / span) * (height - 4);
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  return (
    <Canvas style={{ width, height }}>
      <Path
        color={color}
        path={path.build()}
        strokeCap="round"
        strokeJoin="round"
        strokeWidth={2.2}
        style="stroke"
      />
    </Canvas>
  );
}

const styles = StyleSheet.create({
  doors: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    paddingHorizontal: 20,
    marginTop: 24,
  },
  door: { minHeight: 112, borderRadius: 26, borderCurve: 'continuous', padding: 14, gap: 2 },
  half: { width: '48.6%' },
  wide: { width: '100%', paddingBottom: 56 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '600', alignSelf: 'flex-start' },
  figure: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    alignSelf: 'flex-start',
  },
  picture: { position: 'absolute', end: 14, bottom: 10 },
  tiles: { width: 46, flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  tile: { width: 14, height: 14, borderRadius: 4 },
  columns: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  column: { width: 8, borderRadius: 3 },
  layer: { width: 56, height: 15, borderRadius: 6, borderCurve: 'continuous' },
  fan: { flexDirection: 'row' },
  flow: { width: 40, height: 37 },
  bar: { position: 'absolute', width: 11, borderRadius: 3 },
  base: { position: 'absolute', top: 18, start: 0, end: 0, height: 1 },
});
