import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  I18nManager,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConnectionState } from '@/ConnectionState';
import { DetailLink } from '@/DetailLink';
import { BottomFade } from '@/design/BottomFade';
import { LightScroll, useHeaderRoom } from '@/design/LightScroll';
import { Mark } from '@/design/Mark';
import { MonthTitle } from '@/design/MonthPill';
import { PageHeader } from '@/design/PageHeader';
import { PageLight } from '@/design/PageLight';
import { LARGE_TEXT, ListRow } from '@/ListRow';
import { formatMonthShort } from '@/locale-state';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { formatUnsignedMoney } from '@/money';
import { useExploreHistory, useMoneyData } from '@/MoneyData';
import { MonthSwipe, MotionRow } from '@/Motion';
import { useAppColors } from '@/theme';
import type { SpendingRow } from './model.ts';
import { rowHref } from './Ranking';
import { Summary } from './Summary';
import { categoryName, useMonthSpending, type MonthData } from './useMonthSpending';

export function CategoriesPage() {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const room = useHeaderRoom();
  const { month } = useLocalSearchParams<{ month?: string }>();
  const { status } = useMoneyData();
  const { selected, today, data } = useMonthSpending(month);
  const history = useExploreHistory(month);
  const lit = data?.rows.filter((row) => row.kind === 'category') ?? [];
  const failed = status !== 'ready' || history.error;

  return (
    <View style={[styles.page, { backgroundColor: colors.canvas }]}>
      {failed ? (
        <View style={[styles.page, { paddingTop: room }]}>
          {status !== 'ready' ? (
            <ConnectionState />
          ) : (
            <ConnectionState error={history.error} onRetry={history.retry} />
          )}
        </View>
      ) : (
        <>
          <PageLight first={lit[0]?.color} second={lit[1]?.color} />
          <LightScroll
            contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
            testID="categories-screen"
          >
            {data ? (
              <>
                <MonthSwipe
                  month={data.overview.monthKey}
                  months={selected.months}
                  onSelect={selected.selectMonth}
                  testID="categories-month-swipe"
                >
                  <Summary data={data} size="lg" />
                </MonthSwipe>
                <Rows data={data} today={today} history={history.months} />
              </>
            ) : selected.error ? (
              <Text style={[styles.message, { color: colors.warning }]}>{selected.error}</Text>
            ) : (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.ink} />
                <Text style={[styles.message, { color: colors.muted }]}>
                  {t('loadingCategoryHistory')}
                </Text>
              </View>
            )}
          </LightScroll>
          <BottomFade />
        </>
      )}
      <PageHeader>
        {selected.month ? (
          <MonthTitle
            month={selected.month}
            months={selected.months}
            onSelect={selected.selectMonth}
            testID="categories-month-picker"
          />
        ) : null}
      </PageHeader>
    </View>
  );
}

function Rows({
  data,
  today,
  history,
}: {
  data: MonthData;
  today: string;
  history: ReturnType<typeof useExploreHistory>['months'];
}) {
  const colors = useAppColors();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const { categories, currencyCode, monthKey } = data.overview;
  const trend = history.filter((item) => item.month <= monthKey).slice(-6);
  // A category with nothing this month and something last month still has its change to show.
  const rows: SpendingRow[] = [
    ...data.rows,
    ...categories
      .filter((category) => category.spent === 0 && category.previous !== 0)
      .map(({ name, color }) => ({ kind: 'category' as const, name, value: 0, color })),
  ];
  if (!rows.length) {
    return (
      <Text style={[styles.message, { color: colors.muted }]}>
        {t('noCategoryHistoryAvailable')}
      </Text>
    );
  }
  return (
    <View style={styles.list}>
      {rows.map((row) => {
        const category = categories.find((item) => item.name === row.name);
        const refunded = row.kind === 'refunded';
        const name = refunded ? t('refunded') : categoryName(row.name);
        const amount = formatUnsignedMoney(row.value, currencyCode);
        const delta = category && !refunded ? category.spent - category.previous : null;
        const change =
          delta === null
            ? undefined
            : delta === 0
              ? t('noChange')
              : t(delta < 0 ? 'amountLess' : 'amountMore', {
                  amount: `\u2066${formatUnsignedMoney(delta, currencyCode, Math.abs(delta) < 1)}\u2069`,
                });
        const detail =
          row.kind === 'received' ? [t('netReceived'), change].filter(Boolean).join(' · ') : change;
        const values = refunded
          ? []
          : trend.map((item) => item.categories.find((c) => c.name === row.name)?.spent ?? 0);
        return (
          <MotionRow key={row.name}>
            <DetailLink
              accessibilityHint={t('opensDetailsForMonth', {
                name,
                month: formatMonthShort(monthKey),
              })}
              accessibilityLabel={[name, amount, detail && `${detail} ${t('vsLastMonth')}`]
                .filter(Boolean)
                .join(', ')}
              href={rowHref(row, monthKey, today)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? colors.press : 'transparent' },
              ]}
              testID={`category-row-${row.name}`}
            >
              <ListRow
                accessory={
                  !large && values.length > 1 ? <Spark color={row.color} values={values} /> : null
                }
                amount={amount}
                detail={detail}
                detailColor={delta !== null && delta < 0 ? colors.positive : colors.muted}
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
          </MotionRow>
        );
      })}
    </View>
  );
}

/** Six months of one category, oldest at the reading side. */
function Spark({ color, values }: { color: string; values: number[] }) {
  const width = 56;
  const height = 24;
  const min = Math.min(...values);
  const span = Math.max(1, Math.max(...values) - min);
  const path = Skia.PathBuilder.Make();
  values.forEach((value, index) => {
    const step = (index / (values.length - 1)) * (width - 4) + 2;
    const x = I18nManager.isRTL ? width - step : step;
    const y = height - 2 - ((value - min) / span) * (height - 4);
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  return (
    <Canvas style={{ width, height }}>
      <Path
        color={color}
        path={path.build()}
        strokeCap="round"
        strokeJoin="round"
        strokeWidth={2}
        style="stroke"
      />
    </Canvas>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  list: { marginTop: 16 },
  row: { paddingHorizontal: 20 },
  loading: { minHeight: 240, alignItems: 'center', justifyContent: 'center' },
  message: { paddingHorizontal: 20, paddingTop: 16, fontSize: 15, lineHeight: 21 },
});
