import { useState } from 'react';
import { DetailLink } from '@/DetailLink';
import { GlassSegmentedControl } from '@/GlassSegmentedControl';
import type { HomeData } from '@/fixtures';
import { DirectionalChevron } from '@/DirectionalChevron';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { categoryLabel } from '@/translations';
import { router, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ConnectionState } from '@/ConnectionState';
import { MonthPicker } from '@/MonthPicker';
import { useMoneyData, useOverviewMonth } from '@/MoneyData';
import {
  formatMoney,
  formatSpendingComparison,
  formatUnsignedMoney,
  overviewCashFlow,
  rankCategories,
  type CategoryRanking,
} from '@/money';
import { useAppColors, layout } from '@/theme';
import { ListRow } from '@/ListRow';
import { CategoryMark } from '@/CategoryMark';

type ExploreRowProps = {
  detail: string;
  href: Href;
  icon: string;
  metric?: string;
  testID: string;
  title: string;
};

export default function ExploreScreen() {
  const colors = useAppColors();
  const { status } = useMoneyData();
  const selected = useOverviewMonth();
  const [ranking, setRanking] = useState<CategoryRanking>('spending');
  const home = selected.overview;
  if (status !== 'ready') return <ConnectionState />;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      showsVerticalScrollIndicator={false}
      testID="explore-screen"
    >
      <View style={styles.pageHeader}>
        <Text accessibilityRole="header" style={[styles.pageTitle, { color: colors.text }]}>
          {t('explore')}
        </Text>
        <MonthPicker
          month={selected.month}
          months={selected.months}
          onSelect={selected.selectMonth}
          testID="explore-month-picker"
        />
      </View>
      {home ? (
        <ExploreOverview home={home} ranking={ranking} setRanking={setRanking} />
      ) : selected.error ? (
        <Text style={[styles.hero, { color: colors.warning }]}>{selected.error}</Text>
      ) : (
        <ActivityIndicator style={styles.hero} color={colors.accent} />
      )}
    </ScrollView>
  );
}

function ExploreOverview({
  home,
  ranking,
  setRanking,
}: {
  home: HomeData;
  ranking: CategoryRanking;
  setRanking: (ranking: CategoryRanking) => void;
}) {
  const colors = useAppColors();
  const primaryBudget = home.budgets[0];
  const delta = home.spent - home.previousSpent;
  const params = { month: home.monthKey };
  return (
    <>
      <View style={styles.hero} testID="explore-summary">
        <Text style={[layout.figureLabel, { color: colors.secondary }]}>{t('whereItWent')}</Text>
        <Text
          adjustsFontSizeToFit
          allowFontScaling={false}
          minimumFontScale={0.72}
          numberOfLines={1}
          style={[layout.figure, { color: colors.text }]}
        >
          {formatUnsignedMoney(home.spent, home.currencyCode)}
        </Text>
        <Text style={[styles.heroDelta, { color: colors.secondary }]}>
          {delta === 0
            ? t('unchangedFromLastMonth')
            : formatSpendingComparison(delta, home.currencyCode)}
        </Text>
        <View style={styles.ranking}>
          <GlassSegmentedControl<CategoryRanking>
            options={[
              { label: t('spending'), value: 'spending' },
              { label: t('biggestChanges'), value: 'changes' },
            ]}
            value={ranking}
            onChange={setRanking}
            testID="explore-ranking"
          />
          <CategoryHighlights key={home.monthKey + ranking} home={home} ranking={ranking} />
        </View>
      </View>

      <View style={[styles.list, { backgroundColor: colors.surface }]}>
        <ExploreRow
          detail={t('recentShapeMerchantsAndTransactions')}
          href={{ pathname: '/explore/categories', params }}
          icon="list.bullet.rectangle"
          testID="explore-card-categories"
          title={t('categories')}
        />
        <ExploreRow
          detail={t('howTheSpendingMixChangesOverTime')}
          href={{ pathname: '/explore/monthly-comparison', params }}
          icon="chart.bar.xaxis"
          testID="explore-card-monthly"
          title={t('monthlySpending')}
        />
        <ExploreRow
          detail={t('progressAgainstThePlansFromYourMac')}
          href={{ pathname: '/explore/budgets', params }}
          icon="gauge.with.dots.needle.50percent"
          metric={primaryBudget ? `${Math.round(primaryBudget.usedPercent)}%` : '-'}
          testID="explore-card-budgets"
          title={t('budgets')}
        />
        <ExploreRow
          detail={t('postedIncomeComparedWithSpending')}
          href="/explore/cash-flow"
          icon="arrow.up.arrow.down"
          metric={formatMoney(overviewCashFlow(home.income, home.spent), home.currencyCode)}
          testID="explore-card-cash-flow"
          title={t('cashFlow')}
        />
        <ExploreRow
          detail={t('membershipsAndServiceBills')}
          href="/explore/recurring-payments"
          icon="repeat"
          testID="explore-card-recurring"
          title={t('subscriptions')}
        />
        <ExploreRow
          detail={t('balanceHistoryAndAssetComposition')}
          href="/net-worth"
          icon="chart.xyaxis.line"
          metric={formatUnsignedMoney(home.netWorth, home.currencyCode)}
          testID="explore-card-net-worth"
          title={t('netWorth')}
        />
      </View>
    </>
  );
}

function CategoryHighlights({ home, ranking }: { home: HomeData; ranking: CategoryRanking }) {
  const colors = useAppColors();
  const [expanded, setExpanded] = useState(false);
  const rows = rankCategories(home.categories, ranking);
  const changes = ranking === 'changes';
  if (!rows.length) {
    return (
      <Text style={[styles.heroDelta, { color: colors.secondary }]}>
        {changes ? t('noCategoryChanges') : t('noSpendingToShowYet')}
      </Text>
    );
  }

  const maximum = Math.abs(rows[0].value);
  const limit = 3;
  return (
    <View testID="explore-category-legend">
      {(expanded ? rows : rows.slice(0, limit)).map(({ category, value }) => {
        const name = categoryLabel(category.name);
        const precise = Math.abs(value) < 1;
        const amount = changes
          ? formatMoney(value, home.currencyCode, precise)
          : formatUnsignedMoney(value, home.currencyCode, precise);
        const color = changes ? (value > 0 ? colors.warning : colors.positive) : category.color;
        return (
          <DetailLink
            key={category.name}
            href={{
              pathname: '/category/[name]',
              params: { name: category.name, month: home.monthKey },
            }}
            accessibilityLabel={
              changes ? `${name}, ${amount} ${t('vsLastMonth')}` : `${name}, ${amount}`
            }
            testID={`explore-${ranking}-${category.name}`}
            style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
          >
            <ListRow
              mark={<CategoryMark name={category.name} color={category.color} />}
              title={name}
              amount={amount}
              amountColor={changes ? color : undefined}
            >
              <View style={[layout.track, { backgroundColor: colors.separator }]}>
                <View
                  style={[
                    styles.fill,
                    { backgroundColor: color, width: `${(100 * Math.abs(value)) / maximum}%` },
                  ]}
                />
              </View>
            </ListRow>
          </DetailLink>
        );
      })}
      {rows.length > limit && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          testID="explore-expand-categories"
          onPress={() => setExpanded(!expanded)}
          style={({ pressed }) => [styles.expand, { opacity: pressed ? 0.65 : 1 }]}
        >
          <Text style={[styles.rowTitle, { color: colors.accent }]}>
            {expanded ? t('fewerCategoryRows') : t('allCategoryRows', { count: rows.length })}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function ExploreRow({ detail, href, icon, metric, testID, title }: ExploreRowProps) {
  const colors = useAppColors();
  return (
    <Pressable
      accessibilityHint={detail}
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.62 : 1 }]}
      testID={testID}
    >
      <View style={[styles.icon, { backgroundColor: colors.accentSoft }]}>
        <SymbolView name={icon as never} size={17} tintColor={colors.accent} />
      </View>
      <View style={styles.copy}>
        <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.text }]}>
          {title}
        </Text>
      </View>
      {metric ? (
        <Text
          maxFontSizeMultiplier={1.4}
          numberOfLines={1}
          style={[styles.metric, { color: colors.secondary }]}
        >
          {metric}
        </Text>
      ) : null}
      <DirectionalChevron direction="forward" size={10} tintColor={colors.tertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  pageHeader: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  pageTitle: {
    flexShrink: 1,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  hero: { marginTop: 28 },
  heroDelta: { marginTop: 6, fontSize: 14, lineHeight: 20 },
  ranking: { marginTop: 24, gap: 12 },
  fill: { height: '100%', borderRadius: 2, minWidth: 1 },
  expand: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  list: {
    marginTop: 16,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  row: { minHeight: 52, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  metric: {
    flexShrink: 0,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
});
