import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Sticker } from '@/design/Mark';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { useAppColors } from '@/theme';
import type { useActivityTransactions } from '@/MoneyData';
export function ActivityEmpty({
  result,
  isUnfiltered,
}: {
  result: ReturnType<typeof useActivityTransactions>;
  isUnfiltered: boolean;
}) {
  const colors = useAppColors();
  return (
    <View style={styles.empty} testID="activity-empty">
      {!result.loading && !result.error && isUnfiltered && (
        <View style={styles.stickers}>
          {['Food', 'Transport', 'Shopping'].map((category, index) => (
            <Sticker
              key={category}
              name={category}
              category={category}
              ghost
              surface="canvas"
              size={56}
              tilt={[-8, 5, 10][index]}
              style={{ marginStart: index ? -12 : 0 }}
            />
          ))}
        </View>
      )}
      {result.loading ? <ActivityIndicator color={colors.ink} /> : null}
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>
        {result.loading
          ? t('loadingActivity')
          : result.error
            ? t('couldnTLoadActivity')
            : isUnfiltered
              ? t('noTransactionsYet')
              : t('noMatchingTransactions')}
      </Text>
      <Text style={[styles.emptyText, { color: colors.muted }]}>
        {result.error ??
          (result.loading
            ? t('readingTransactionsFromYourMac')
            : isUnfiltered
              ? t('newActivityWillAppearAfterYourMacSyncs')
              : t('clearSearchOrChooseAnotherFilter'))}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  stickers: { flexDirection: 'row', opacity: 0.35, marginBottom: 16 },
  empty: { alignItems: 'center', paddingHorizontal: 34, paddingTop: 72 },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
  emptyText: { marginTop: 8, fontSize: 15, textAlign: 'center' },
});
