import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './LocalizedText';
import { useAppColors } from './theme';

/** The app's one list row: mark, name over a quiet line, amount. Rows are parted by space alone. */
export function ListRow({
  mark,
  title,
  detail,
  detailColor,
  amount,
  amountColor,
  amountDetail,
  accessory,
  children,
}: {
  mark?: ReactNode;
  title: string;
  detail?: string;
  detailColor?: string;
  amount?: string;
  amountColor?: string;
  amountDetail?: ReactNode;
  accessory?: ReactNode;
  children?: ReactNode;
}) {
  const colors = useAppColors();
  return (
    <View style={styles.row}>
      {mark}
      <View style={styles.copy}>
        <Text
          maxFontSizeMultiplier={1.6}
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
        >
          {title}
        </Text>
        {detail ? (
          <Text
            maxFontSizeMultiplier={1.5}
            numberOfLines={1}
            style={[styles.detail, { color: detailColor ?? colors.secondary }]}
          >
            {detail}
          </Text>
        ) : null}
        {children}
      </View>
      {accessory}
      {amount ? (
        <View style={styles.amounts}>
          <Text
            maxFontSizeMultiplier={1.4}
            numberOfLines={1}
            style={[styles.amount, { color: amountColor ?? colors.text }]}
          >
            {amount}
          </Text>
          {typeof amountDetail === 'string' ? (
            <Text
              maxFontSizeMultiplier={1.4}
              numberOfLines={1}
              style={[styles.detail, { color: colors.secondary }]}
            >
              {amountDetail}
            </Text>
          ) : (
            amountDetail
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 56, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  detail: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  amounts: { flexShrink: 0, alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 16, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
