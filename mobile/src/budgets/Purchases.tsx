import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useCategoryColor } from '@/activity/category-colors';
import { Mark } from '@/design/Mark';
import { formatFigureParts } from '@/design/tokens';
import { LARGE_TEXT } from '@/ListRow';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { useActivityTransactions } from '@/MoneyData';
import { formatDayMonth } from './format';

const SHOWN = 4;

export interface PurchasesProps {
  name: string;
  categories: string[];
  month: string;
  currencyCode: string;
  ink: string;
  onRetry: () => void;
}

/** The newest purchases a budget counted, and the way to all of them. */
export function Purchases({ name, categories, month, currencyCode, ink, onRetry }: PurchasesProps) {
  const categoryColor = useCategoryColor();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const through = endOfMonth(month);
  const criteria = useMemo(
    () => ({
      ...(categories.length ? { categories } : {}),
      direction: 'debit' as const,
      inclusion: 'included' as const,
      startDate: `${month}-01`,
      endDate: through,
    }),
    [categories, month, through],
  );
  const { error, hasMore, loading, transactions } = useActivityTransactions(
    '',
    'all',
    criteria,
    true,
  );

  if (loading) return <ActivityIndicator color={ink} style={styles.loader} />;
  if (error)
    return (
      <View>
        <Text style={[styles.note, { color: ink }]}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.action}>
          <Text style={[styles.actionText, { color: ink }]}>{t('tryAgain')}</Text>
        </Pressable>
      </View>
    );
  if (!transactions.length)
    return (
      <Text style={[styles.note, { color: ink }]}>{t('noMatchingTransactionsThisMonth')}</Text>
    );

  return (
    <View>
      {transactions.slice(0, SHOWN).map((item) => {
        const parts = formatFigureParts(item.amount, item.currencyCode ?? currencyCode);
        const date = formatDayMonth(item.effectiveDate || item.occurredAt.slice(0, 10));
        return (
          <Pressable
            accessibilityHint={t('opensTransactionDetails')}
            accessibilityLabel={`${item.merchant}, ${date}, ${parts.text}`}
            accessibilityRole="button"
            key={item.id}
            onPress={() => router.push(`/transaction/${item.id}`)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: `${ink}14` }]}
            testID={`budget-transaction-${item.id}`}
          >
            <Mark
              category={item.category}
              categoryColor={categoryColor(item.category)}
              name={item.merchant}
              size={38}
            />
            <View style={styles.copy}>
              <Text numberOfLines={large ? 2 : 1} style={[styles.name, { color: ink }]}>
                {item.merchant}
              </Text>
              <Text style={[styles.date, { color: `${ink}a6` }]}>{date}</Text>
            </View>
            <Text maxFontSizeMultiplier={1.6} style={[styles.amount, { color: ink }]}>
              {'\u2066'}
              {parts.sign}
              <Text style={{ color: `${ink}a6` }}>{parts.symbol}</Text>
              {parts.integer}
              <Text style={{ color: `${ink}a6` }}>{parts.decimals}</Text>
              {'\u2069'}
            </Text>
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: '/monthly-activity',
            params: {
              through,
              flow: 'debit',
              title: name,
              ...(categories.length ? { categories: JSON.stringify(categories) } : {}),
            },
          })
        }
        style={styles.action}
        testID="budget-all"
      >
        <Text style={[styles.actionText, { color: ink }]}>
          {hasMore ? t('all') : t('allWithCount', { count: transactions.length })}
        </Text>
      </Pressable>
    </View>
  );
}

function endOfMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);
  const day = new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  loader: { height: 112 },
  note: { paddingHorizontal: 22, paddingVertical: 16, fontSize: 15, lineHeight: 20 },
  row: {
    minHeight: 56,
    paddingVertical: 6,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copy: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  name: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  date: { fontSize: 13, lineHeight: 18 },
  amount: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  action: { minHeight: 44, paddingHorizontal: 22, justifyContent: 'center' },
  actionText: { fontSize: 15, fontWeight: '600' },
});
