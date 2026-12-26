import type { ReactNode } from 'react';
import { I18nManager, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from './LocalizedText';
import { useAppColors } from './theme';

/** From this font scale on, one line or one third of the width no longer holds a name or amount. */
export const LARGE_TEXT = 1.4;

/** Hit slop for rows that swipe: the screen's edge stays free for swiping back. */
export const BACK_EDGE = I18nManager.isRTL ? { right: -24 } : { left: -24 };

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
  amount?: ReactNode;
  amountColor?: string;
  amountDetail?: ReactNode;
  accessory?: ReactNode;
  children?: ReactNode;
}) {
  const colors = useAppColors();
  const largeText = useWindowDimensions().fontScale >= LARGE_TEXT;
  return (
    <View style={styles.row}>
      {mark}
      <View style={styles.copy}>
        <Text
          maxFontSizeMultiplier={1.6}
          numberOfLines={largeText ? 2 : 1}
          style={[styles.title, { color: colors.ink }]}
        >
          {title}
        </Text>
        {detail ? (
          <Text
            maxFontSizeMultiplier={1.5}
            numberOfLines={1}
            style={[styles.detail, { color: detailColor ?? colors.muted }]}
          >
            {detail}
          </Text>
        ) : null}
        {children}
      </View>
      {accessory}
      {amount ? (
        <View style={styles.amounts}>
          {typeof amount === 'string' ? (
            <Text
              maxFontSizeMultiplier={1.4}
              numberOfLines={1}
              style={[styles.amount, { color: amountColor ?? colors.ink }]}
            >
              {amount}
            </Text>
          ) : (
            amount
          )}
          {typeof amountDetail === 'string' ? (
            <Text
              maxFontSizeMultiplier={1.4}
              numberOfLines={1}
              style={[styles.detail, { color: colors.muted }]}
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
  row: { minHeight: 62, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 14 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.17 },
  detail: { fontSize: 14, lineHeight: 18, fontVariant: ['tabular-nums'] },
  amounts: { flexShrink: 0, alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
