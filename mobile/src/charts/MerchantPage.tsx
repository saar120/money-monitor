import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import { useCategoryColor } from '@/activity/category-colors';
import { resolveMarkColor } from '@/design/Mark';
import { MonthTitle } from '@/design/MonthPill';
import { RollingFigure } from '@/design/RollingFigure';
import { Headline } from '@/explore/Summary';
import { comparisonWords, categoryName } from '@/explore/useMonthSpending';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useActivityTransactions, useExploreHistory, useMoneyData } from '@/MoneyData';
import { useAppColors } from '@/theme';
import { ChartPage, MonthRows, Purchases, SectionTitle } from './ChartPage';
import { Identity } from './Identity';
import { compareMonths, endOfMonth } from './model.ts';

export function MerchantPage() {
  const colors = useAppColors();
  const dark = useColorScheme() === 'dark';
  const categoryColor = useCategoryColor();
  const { name, month: asked } = useLocalSearchParams<{ name: string; month?: string }>();
  const { home } = useMoneyData();
  const history = useExploreHistory(asked);
  const { months } = history;
  const [picked, setPicked] = useState(asked);
  const snapshot = months.find((item) => item.month === picked) ?? months.at(-1);
  const month = snapshot?.month ?? '';
  const merchant = snapshot?.merchants.find((item) => item.name === name);
  // A month without the merchant still knows its category from the others.
  const category =
    merchant?.category ??
    months.flatMap((item) => item.merchants).find((item) => item.name === name)?.category;
  const color = category ? categoryColor(category) : null;
  const criteria = useMemo(
    () => (month ? { startDate: `${month}-01`, endDate: endOfMonth(month) } : undefined),
    [month],
  );
  const purchases = useActivityTransactions(name ?? '', 'all', criteria);

  const content = () => {
    if (!snapshot) return null;
    const comparison = merchant
      ? compareMonths(
          merchant.current,
          merchant.previous,
          month,
          month === home?.currentDate.slice(0, 7),
        )
      : null;
    return (
      <>
        <Identity category={category} categoryColor={color} name={name}>
          {category ? (
            <Pressable
              accessibilityLabel={categoryName(category)}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() =>
                router.push({ pathname: '/category/[name]', params: { name: category, month } })
              }
              style={({ pressed }) => [
                styles.pill,
                { backgroundColor: pressed ? colors.press : colors.fill },
              ]}
              testID="merchant-category"
            >
              <View style={[styles.dot, { backgroundColor: color ?? colors.faint }]} />
              <Text maxFontSizeMultiplier={1.4} style={[styles.pillText, { color: colors.ink }]}>
                {categoryName(category)}
              </Text>
            </Pressable>
          ) : null}
        </Identity>
        {merchant ? (
          <Headline
            align="center"
            good={comparison?.kind === 'less'}
            note={[
              merchant.current < 0 ? t('netReceived') : null,
              comparisonWords(comparison, snapshot.currencyCode),
            ]
              .filter(Boolean)
              .join(' · ')}
          >
            <RollingFigure
              currencyCode={snapshot.currencyCode}
              sign="never"
              testID="merchant-total"
              value={merchant.current}
            />
          </Headline>
        ) : (
          <Headline align="center" label={t('noSpendingThisMonth')}>
            {null}
          </Headline>
        )}
        <MonthRows month={month}>
          <SectionTitle
            detail={merchant ? t('purchaseCount', { count: merchant.count }) : undefined}
            title={t('purchases')}
          />
          <Purchases
            categoryColor={categoryColor}
            currencyCode={snapshot.currencyCode}
            error={purchases.error}
            loading={purchases.loading}
            transactions={purchases.transactions}
          />
        </MonthRows>
      </>
    );
  };

  return (
    <ChartPage
      header={
        <MonthTitle
          month={month}
          months={months.map((item) => item.month)}
          onSelect={setPicked}
          testID="merchant-month-picker"
        />
      }
      history={history}
      light={{ first: merchant ? resolveMarkColor(name, category, color, dark).bg : null }}
      loading={t('loadingMerchantHistory')}
      testID="merchant-detail"
      unavailable={t('merchantHistoryIsUnavailable')}
    >
      {content()}
    </ChartPage>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  dot: { width: 10, height: 10, borderRadius: 4 },
  pillText: { fontSize: 14, fontWeight: '600' },
});
