import type { Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { DetailLink } from '@/DetailLink';
import { daysInMonth } from '@/design/home-model';
import { Mark } from '@/design/Mark';
import { Segmented } from '@/design/Segmented';
import { ListRow } from '@/ListRow';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { formatMoney, formatUnsignedMoney, rankCategories, type CategoryRanking } from '@/money';
import { useAppColors } from '@/theme';
import type { SpendingRow } from './model.ts';
import { categoryName, type MonthData } from './useMonthSpending';

const SHOWN = 3;

export function rowHref(
  row: Pick<SpendingRow, 'kind' | 'name'>,
  month: string,
  today: string,
): Href {
  if (row.kind !== 'refunded') {
    return { pathname: '/category/[name]', params: { name: row.name, month } };
  }
  const through = today.startsWith(month)
    ? today
    : `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  return { pathname: '/monthly-activity', params: { through, flow: 'credit' } };
}

export function Ranking({ data, today }: { data: MonthData; today: string }) {
  const colors = useAppColors();
  const [ranking, setRanking] = useState<CategoryRanking>('spending');
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const { monthKey, currencyCode, categories } = data.overview;
  const shownFor = `${monthKey}:${ranking}`;
  const expanded = expandedFor === shownFor;
  const changes = ranking === 'changes';
  const rows: SpendingRow[] = changes
    ? rankCategories(categories, 'changes').map(({ category, value }) => ({
        kind: 'category',
        name: category.name,
        value,
        color: category.color,
      }))
    : data.rows;
  const largest = Math.max(0, ...rows.map((row) => (row.kind === 'category' ? row.value : 0)));

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {t('categories')}
        </Text>
        <Segmented<CategoryRanking>
          onChange={setRanking}
          options={[
            { value: 'spending', label: t('spending') },
            { value: 'changes', label: t('changes') },
          ]}
          testID="explore-ranking"
          value={ranking}
        />
      </View>
      {rows.length ? (
        <Animated.View
          key={ranking}
          entering={FadeIn.duration(120)}
          testID="explore-category-legend"
        >
          {(expanded ? rows : rows.slice(0, SHOWN)).map((row) => {
            const refunded = row.kind === 'refunded';
            const name = refunded ? t('refunded') : categoryName(row.name);
            const value = changes ? row.value : Math.abs(row.value);
            const format = changes ? formatMoney : formatUnsignedMoney;
            const amount = format(value, currencyCode, Math.abs(value) < 1);
            const received = row.kind === 'received' ? t('netReceived') : undefined;
            const tint = value > 0 ? colors.ink : colors.positive;
            return (
              <DetailLink
                key={row.name}
                accessibilityLabel={[name, amount, changes ? t('vsLastMonth') : received]
                  .filter(Boolean)
                  .join(', ')}
                href={rowHref(row, monthKey, today)}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: pressed ? colors.press : 'transparent' },
                ]}
                testID={`explore-${ranking}-${row.name}`}
              >
                <ListRow
                  amount={
                    changes ? (
                      <View style={styles.change}>
                        <SymbolView
                          name={value > 0 ? 'arrow.up' : 'arrow.down'}
                          size={12}
                          tintColor={tint}
                        />
                        <Text maxFontSizeMultiplier={1.4} style={[styles.amount, { color: tint }]}>
                          {amount}
                        </Text>
                      </View>
                    ) : (
                      amount
                    )
                  }
                  detail={received}
                  mark={
                    <Mark
                      category={refunded ? 'transfer' : row.name}
                      categoryColor={row.color}
                      name={name}
                      size={42}
                    />
                  }
                  title={name}
                >
                  {!changes && row.kind === 'category' ? (
                    <View
                      style={[
                        styles.bar,
                        { backgroundColor: row.color, width: `${(100 * row.value) / largest}%` },
                      ]}
                    />
                  ) : null}
                </ListRow>
              </DetailLink>
            );
          })}
          {rows.length > SHOWN ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              hitSlop={8}
              onPress={() => setExpandedFor(expanded ? null : shownFor)}
              style={({ pressed }) => [
                styles.more,
                { backgroundColor: pressed ? colors.press : colors.fill },
              ]}
              testID="explore-expand-categories"
            >
              <Text maxFontSizeMultiplier={1.3} style={[styles.moreText, { color: colors.ink }]}>
                {expanded ? t('fewerCategoryRows') : t('allCategoryRows', { count: rows.length })}
              </Text>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : (
        <Text style={[styles.empty, { color: colors.muted }]}>
          {changes ? t('noCategoryChanges') : t('noSpendingToShowYet')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 24 },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    marginBottom: 4,
  },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  row: { paddingHorizontal: 20 },
  bar: { height: 4, borderRadius: 2, minWidth: 2, marginTop: 4 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  amount: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  more: {
    alignSelf: 'center',
    minHeight: 34,
    borderRadius: 17,
    paddingHorizontal: 16,
    justifyContent: 'center',
    marginTop: 4,
  },
  moreText: { fontSize: 14, fontWeight: '600' },
  empty: { paddingHorizontal: 20, paddingVertical: 16, fontSize: 15, lineHeight: 21 },
});
