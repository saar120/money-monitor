import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { GlassChrome, ScaleButton } from '@/design/GlassButton';
import { Figure } from '@/design/Figure';
import { Text } from '@/LocalizedText';
import { LARGE_TEXT } from '@/ListRow';
import { t } from '@/localization';
import { useAppColors } from '@/theme';
import type { Selection } from './useSelection';
import { transactionTotal } from './group-transactions.ts';

export function SelectionBar({
  selection,
  bottom,
  onHeight,
}: {
  selection: Selection;
  bottom: number;
  onHeight: (height: number) => void;
}) {
  const c = useAppColors();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const { chosen, selectedIds, bulkBusy, waiting } = selection;
  const total = transactionTotal(chosen);
  const disabled = !selectedIds.length || !!bulkBusy;
  function action(id: string, label: string, onPress: () => void, ai = false) {
    const color = ai ? c.onInk : c.ink;
    return (
      <ScaleButton
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={`activity-bulk-${id}`}
        disabled={disabled}
        onPress={onPress}
        containerStyle={[styles.grow, ai && large && styles.full]}
        style={[styles.action, { backgroundColor: ai ? c.ink : c.fill }]}
      >
        {ai &&
          (bulkBusy === 'ai' ? (
            <ActivityIndicator color={color} />
          ) : (
            <SymbolView name="sparkles" size={15} tintColor={color} />
          ))}
        <Text numberOfLines={2} adjustsFontSizeToFit style={[styles.label, { color }]}>
          {label}
        </Text>
      </ScaleButton>
    );
  }
  return (
    <View
      testID="activity-selection-bar"
      style={[styles.wrap, { bottom: bottom + 8 }]}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
    >
      <GlassChrome style={styles.bar}>
        <View style={styles.line}>
          <Text style={[styles.count, { color: c.ink }]}>
            {t('selectedCount', { count: selectedIds.length })}
          </Text>
          {total && <Figure {...total} size="sm" align="end" />}
        </View>
        <View style={[styles.line, large && styles.wrapActions]}>
          {action('category', t('setCategory'), () => selection.setPicker({ kind: 'selection' }))}
          {!!waiting.length && action('reviewed', t('reviewed'), selection.applyBulkReviewed)}
          {action(
            'categorize-ai',
            bulkBusy === 'ai' ? t('categorizing') : t('categorizeWithAi'),
            selection.categorizeSelectedWithAi,
            true,
          )}
        </View>
      </GlassChrome>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { position: 'absolute', start: 12, end: 12 },
  bar: { borderRadius: 26, padding: 12, gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  count: { flex: 1, fontSize: 17, fontWeight: '600', paddingStart: 6 },
  wrapActions: { flexWrap: 'wrap' },
  full: { flexBasis: '100%' },
  grow: { flexGrow: 1 },
  action: {
    minHeight: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
  },
  label: { flexShrink: 1, textAlign: 'center', fontSize: 15, fontWeight: '600' },
});
