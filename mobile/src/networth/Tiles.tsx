import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { LARGE_TEXT } from '@/ListRow';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { formatUnsignedMoney } from '@/money';
import { useAppColors } from '@/theme';
import { assetsShare } from './model.ts';

/** Assets and debts side by side, as wide as their share. At large text they stack. */
export function Tiles({
  assets,
  debts,
  currencyCode,
}: {
  assets: number;
  debts: number;
  currencyCode: string;
}) {
  const colors = useAppColors();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const share = assetsShare(assets, debts);
  const tiles = [
    { name: t('assets'), value: assets, flex: share, background: `${colors.positive}1f` },
    { name: t('debts'), value: debts, flex: 1 - share, background: colors.fill },
  ];
  return (
    <View style={[styles.row, large && styles.stacked]}>
      {tiles.map((tile) => {
        const value = formatUnsignedMoney(tile.value, currencyCode);
        return (
          <View
            accessible
            accessibilityLabel={`${tile.name}, ${value}`}
            key={tile.name}
            style={[
              styles.tile,
              !large && { flex: tile.flex },
              { backgroundColor: tile.background },
            ]}
          >
            <Text style={[styles.name, { color: colors.muted }]}>{tile.name}</Text>
            <Text
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.5}
              numberOfLines={1}
              style={[styles.value, { color: colors.ink }]}
            >
              {value}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginTop: 28 },
  stacked: { flexDirection: 'column' },
  tile: {
    minHeight: 120,
    borderRadius: 26,
    borderCurve: 'continuous',
    padding: 16,
    justifyContent: 'space-between',
    gap: 12,
  },
  name: { fontSize: 15, lineHeight: 20 },
  value: { fontSize: 20, lineHeight: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
