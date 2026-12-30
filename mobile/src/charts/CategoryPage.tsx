import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useCategoryColor } from '@/activity/category-colors';
import { Columns } from '@/design/Columns';
import { Mark } from '@/design/Mark';
import { monthName, MonthTitle } from '@/design/MonthPill';
import { RollingFigure } from '@/design/RollingFigure';
import { solid } from '@/design/tokens';
import { Headline } from '@/explore/Summary';
import { comparisonWords, categoryName } from '@/explore/useMonthSpending';
import { ListRow } from '@/ListRow';
import { formatMonthShort } from '@/locale-state';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { categoryTransactions, formatUnsignedMoney } from '@/money';
import { useActivityTransactions, useExploreHistory, useMoneyData } from '@/MoneyData';
import { MonthSwipe } from '@/Motion';
import { useAppColors } from '@/theme';
import {
  Cells,
  ChartPage,
  Message,
  MonthRows,
  Purchases,
  RangeSwitch,
  SectionTitle,
  styles,
} from './ChartPage';
import { Identity } from './Identity';
import {
  compareMonths,
  endOfMonth,
  merchantBreakdown,
  monthsEndingAt,
  monthStats,
  type Range,
} from './model.ts';

export function CategoryPage() {
  const colors = useAppColors();
  const categoryColor = useCategoryColor();
  const { name, month: asked } = useLocalSearchParams<{ name: string; month?: string }>();
  const { home } = useMoneyData();
  const history = useExploreHistory(asked);
  const { months } = history;
  const [range, setRange] = useState<Range>('6');
  // The month shown, and the month the chart ends at: tapping a column keeps the chart in place.
  const [picked, setPicked] = useState<{ month?: string; end?: string }>({
    month: asked,
    end: asked,
  });
  const snapshot = months.find((item) => item.month === picked.month) ?? months.at(-1);
  const month = snapshot?.month ?? '';
  const shown = monthsEndingAt(months, picked.end ?? month, range);
  const category = snapshot?.categories.find((item) => item.name === name);
  const criteria = useMemo(
    () =>
      month ? { category: name, startDate: `${month}-01`, endDate: endOfMonth(month) } : undefined,
    [name, month],
  );
  const purchases = useActivityTransactions('', 'all', criteria);

  const turnTo = (next: string) => setPicked({ month: next, end: next });
  const color = solid(category?.color ?? categoryColor(name));
  const title = categoryName(name);
  const currencyCode = snapshot?.currencyCode;
  const amount = (value: number) => formatUnsignedMoney(value, currencyCode);

  const values = shown.map((item) => ({
    month: item.month,
    value: item.categories.find((candidate) => candidate.name === name)?.spent ?? 0,
  }));
  const stats = monthStats(values);
  const columns = values.map((item) => ({
    key: item.month,
    label: formatMonthShort(item.month),
    accessibilityLabel: [
      monthName(item.month, 'numeric'),
      amount(item.value),
      item.value < 0 ? t('netReceived') : null,
    ]
      .filter(Boolean)
      .join(', '),
    parts: [{ key: name, value: item.value, color }],
  }));

  const content = () => {
    if (!snapshot) return null;
    if (!category) return <Message>{t('noCategorySpending', { name: title })}</Message>;
    const { spent, previous } = category;
    const comparison = compareMonths(
      spent,
      previous,
      month,
      month === home?.currentDate.slice(0, 7),
    );
    const share =
      spent > 0
        ? t('shareOfMonth', {
            percent: snapshot.spending ? Math.round((spent / snapshot.spending) * 100) : 0,
            month: monthName(month),
          })
        : t(spent < 0 ? 'netReceived' : 'noNetSpending');
    const { rows, other } = merchantBreakdown(snapshot.merchants, category);
    const change = (delta: number) =>
      delta === 0
        ? t('noChange')
        : t(delta < 0 ? 'amountLess' : 'amountMore', { amount: `\u2066${amount(delta)}\u2069` });
    const changeColor = (delta: number) => (delta < 0 ? colors.positive : colors.muted);
    return (
      <>
        <MonthSwipe
          month={month}
          months={months.map((item) => item.month)}
          onSelect={turnTo}
          testID="category-month-swipe"
        >
          <Identity category={name} categoryColor={color} name={title} />
          <Headline
            align="center"
            good={comparison?.kind === 'less'}
            note={[share, comparisonWords(comparison, snapshot.currencyCode)]
              .filter(Boolean)
              .join(' · ')}
          >
            <RollingFigure
              currencyCode={currencyCode}
              sign="never"
              testID="category-total"
              value={spent}
            />
          </Headline>
        </MonthSwipe>
        <View
          accessibilityLabel={t('spendingTrendMonths', { name: title, count: range })}
          style={styles.row}
        >
          <Columns
            barTestID="category-bar"
            columns={columns}
            height={180}
            onSelect={(next) => setPicked((current) => ({ ...current, month: next }))}
            selected={month}
            testID="category-history-scrubber"
            top={amount(Math.max(0, ...values.map((item) => item.value)))}
          />
        </View>
        <RangeSwitch
          onChange={(next) => {
            setRange(next);
            // A shorter chart that no longer holds the month ends at it instead.
            if (!monthsEndingAt(months, picked.end ?? month, next).some((m) => m.month === month)) {
              setPicked({ month, end: month });
            }
          }}
          testID="category-range"
          value={range}
        />
        {stats ? (
          <Cells
            cells={[
              { label: t('average'), value: amount(stats.average) },
              {
                label: t('highest'),
                value: amount(stats.highest.value),
                detail: monthName(stats.highest.month, 'numeric'),
              },
              {
                label: t('lowest'),
                value: amount(stats.lowest.value),
                detail: monthName(stats.lowest.month, 'numeric'),
              },
            ]}
          />
        ) : null}

        <MonthRows month={month}>
          <SectionTitle title={t('merchants')} />
          {rows.map((merchant) => {
            const delta = merchant.current - merchant.previous;
            const count = t('purchaseCount', { count: merchant.count });
            return (
              <Pressable
                accessibilityHint={t('opensMerchantDetails', { name: merchant.name })}
                accessibilityLabel={[
                  merchant.name,
                  amount(merchant.current),
                  count,
                  `${change(delta)} ${t('vsLastMonth')}`,
                ].join(', ')}
                accessibilityRole="button"
                key={merchant.name}
                onPress={() =>
                  router.push({
                    pathname: '/merchant/[name]',
                    params: { name: merchant.name, month },
                  })
                }
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.press }]}
                testID={`category-merchant-${merchant.name}`}
              >
                <ListRow
                  amount={amount(merchant.current)}
                  amountDetail={<ChangeText color={changeColor(delta)}>{change(delta)}</ChangeText>}
                  detail={count}
                  mark={
                    <Mark category={name} categoryColor={color} name={merchant.name} size={42} />
                  }
                  title={merchant.name}
                />
              </Pressable>
            );
          })}
          {other ? (
            <View style={styles.row}>
              <ListRow
                amount={amount(other.value)}
                amountDetail={
                  <ChangeText color={changeColor(other.delta)}>{change(other.delta)}</ChangeText>
                }
                mark={<Mark category={name} categoryColor={color} name={title} size={42} />}
                title={t('otherMerchants')}
              />
            </View>
          ) : !rows.length ? (
            <Message>{t('noMerchantComparisonForThisMonth')}</Message>
          ) : null}

          <SectionTitle title={t('purchases')} />
          <Purchases
            categoryColor={categoryColor}
            currencyCode={snapshot.currencyCode}
            error={purchases.error}
            loading={purchases.loading}
            transactions={categoryTransactions(purchases.transactions, name)}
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
          onSelect={turnTo}
          testID="category-month-picker"
        />
      }
      history={history}
      light={{ first: category ? color : null }}
      loading={t('loadingCategoryHistory')}
      testID="category-detail"
      unavailable={t('categoryHistoryIsUnavailable')}
    >
      {content()}
    </ChartPage>
  );
}

function ChangeText({ color, children }: { color: string; children: string }) {
  return (
    <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[changeStyle, { color }]}>
      {children}
    </Text>
  );
}

const changeStyle = { fontSize: 14, lineHeight: 18 } as const;
