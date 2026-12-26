import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConnectionState } from '@/ConnectionState';
import { BottomFade } from '@/design/BottomFade';
import { LightScroll, useHeaderRoom } from '@/design/LightScroll';
import { Mark } from '@/design/Mark';
import { PageHeader } from '@/design/PageHeader';
import { PageLight, type PageLightProps } from '@/design/PageLight';
import { Segmented } from '@/design/Segmented';
import { LARGE_TEXT, ListRow } from '@/ListRow';
import { currentLocale } from '@/locale-state';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import type { Transaction } from '@/fixtures';
import { formatMoney } from '@/money';
import { useMoneyData, type useExploreHistory } from '@/MoneyData';
import { useAppColors } from '@/theme';
import type { Range } from './model.ts';

/**
 * The frame of a chart page: light, scrolling content and a header over both. Until the history is
 * there, its loading or failure takes the content's place.
 */
export function ChartPage({
  history,
  loading,
  unavailable,
  light,
  title,
  header,
  testID,
  children,
}: {
  history: ReturnType<typeof useExploreHistory>;
  loading: string;
  unavailable: string;
  light?: PageLightProps;
  title?: string;
  /** Takes the title's place, for the month menu. */
  header?: ReactNode;
  testID: string;
  children: ReactNode;
}) {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const room = useHeaderRoom();
  const { home, status } = useMoneyData();
  const connected = status === 'ready' && !!home;
  const ready = connected && !history.error && history.months.length > 0;

  return (
    <View style={[styles.page, { backgroundColor: colors.canvas }]}>
      {ready ? (
        <>
          <PageLight {...light} />
          <LightScroll
            contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
            showsVerticalScrollIndicator={false}
            testID={testID}
          >
            {children}
          </LightScroll>
          <BottomFade />
        </>
      ) : (
        <View style={[styles.page, { paddingTop: room }]} testID={testID}>
          {!connected ? (
            <ConnectionState />
          ) : history.error ? (
            <ConnectionState error={history.error} onRetry={history.retry} />
          ) : (
            <View style={styles.waiting}>
              {history.loading ? <ActivityIndicator color={colors.ink} /> : null}
              <Text style={[styles.message, { color: colors.muted }]}>
                {history.loading ? loading : unavailable}
              </Text>
            </View>
          )}
        </View>
      )}
      <PageHeader title={title}>{ready ? header : null}</PageHeader>
    </View>
  );
}

export function RangeSwitch({
  value,
  onChange,
  testID,
}: {
  value: Range;
  onChange: (value: Range) => void;
  testID: string;
}) {
  return (
    <View style={styles.range}>
      <Segmented
        onChange={onChange}
        options={[
          { value: '3', label: t('message3M') },
          { value: '6', label: t('message6M') },
          { value: '12', label: t('message1Y') },
        ]}
        testID={testID}
        value={value}
      />
    </View>
  );
}

/** Figures side by side without boxes; at large text they stack. */
export function Cells({
  cells,
}: {
  cells: readonly { label: string; value: string; detail?: string; dot?: string }[];
}) {
  const colors = useAppColors();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  return (
    <View style={[styles.cells, large && styles.stacked]}>
      {cells.map((cell) => (
        <View
          accessible
          accessibilityLabel={[cell.label, cell.value, cell.detail].filter(Boolean).join(', ')}
          key={cell.label}
          style={large ? styles.cellWide : styles.cell}
        >
          <Text
            maxFontSizeMultiplier={1.4}
            numberOfLines={1}
            style={[styles.cellValue, { color: colors.ink }]}
          >
            {cell.value}
          </Text>
          <View style={styles.cellLabel}>
            {cell.dot ? <View style={[styles.dot, { backgroundColor: cell.dot }]} /> : null}
            <Text maxFontSizeMultiplier={1.4} style={[styles.small, { color: colors.muted }]}>
              {cell.label}
            </Text>
          </View>
          {cell.detail ? (
            <Text maxFontSizeMultiplier={1.4} style={[styles.small, { color: colors.faint }]}>
              {cell.detail}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  const colors = useAppColors();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.ink }]}>
        {title}
      </Text>
      {detail ? (
        <Text maxFontSizeMultiplier={1.4} style={[styles.small, { color: colors.muted }]}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export function Message({ children, warning }: { children: string; warning?: boolean }) {
  const colors = useAppColors();
  return (
    <Text style={[styles.message, { color: warning ? colors.warning : colors.muted }]}>
      {children}
    </Text>
  );
}

/** Rows that fade in together when the month they belong to changes. */
export function MonthRows({ month, children }: { month: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View key={month} entering={reduced ? undefined : FadeIn.duration(120)}>
      {children}
    </Animated.View>
  );
}

/** A month's purchases, each opening its details sheet. */
export function Purchases({
  transactions,
  loading,
  error,
  categoryColor,
  currencyCode,
}: {
  transactions: readonly Transaction[];
  loading: boolean;
  error: string | null;
  categoryColor: (category: string) => string;
  currencyCode: string;
}) {
  const colors = useAppColors();
  if (!transactions.length) {
    if (loading) return <ActivityIndicator color={colors.ink} style={styles.loadingRows} />;
    if (error) return <Message warning>{error}</Message>;
    return <Message>{t('noMatchingTransactionsInThisMonth')}</Message>;
  }
  const day = new Intl.DateTimeFormat(currentLocale(), { month: 'long', day: 'numeric' });
  return transactions.map((transaction) => {
    const date = day.format(new Date(transaction.occurredAt));
    const amount = formatMoney(transaction.amount, transaction.currencyCode ?? currencyCode, true);
    return (
      <Pressable
        accessibilityHint={t('opensTransactionDetails')}
        accessibilityLabel={[transaction.merchant, amount, date].join(', ')}
        accessibilityRole="button"
        key={transaction.id}
        onPress={() => router.push(`/transaction/${transaction.id}`)}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.press }]}
        testID={`transaction-${transaction.id}`}
      >
        <ListRow
          amount={amount}
          detail={date}
          mark={
            <Mark
              category={transaction.category}
              categoryColor={categoryColor(transaction.category)}
              name={transaction.merchant}
              size={42}
            />
          }
          title={transaction.merchant}
        />
      </Pressable>
    );
  });
}

export const styles = StyleSheet.create({
  page: { flex: 1 },
  waiting: { minHeight: 240, alignItems: 'center', justifyContent: 'center', gap: 12 },
  message: { paddingHorizontal: 20, paddingTop: 12, fontSize: 15, lineHeight: 21 },
  range: { alignItems: 'center', marginTop: 16 },
  cells: { flexDirection: 'row', paddingHorizontal: 20, marginTop: 24, gap: 12 },
  stacked: { flexDirection: 'column' },
  cell: { flex: 1, alignItems: 'center', gap: 2 },
  cellWide: { alignItems: 'flex-start', gap: 2 },
  cellValue: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  cellLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  small: { fontSize: 13, lineHeight: 18 },
  section: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    marginTop: 28,
    marginBottom: 4,
  },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700', flexShrink: 1 },
  loadingRows: { marginTop: 16 },
  row: { paddingHorizontal: 20 },
});
