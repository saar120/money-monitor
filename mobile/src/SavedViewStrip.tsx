import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassChrome, ScaleButton } from '@/design/GlassButton';
import { currentLocale, t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useMoneyData } from '@/MoneyData';
import { useAppColors } from '@/theme';

/** Height of a page header's row: the strip floats just under it, so no header control is covered. */
const HEADER_ROW = 54;

function useIsSavedView() {
  const { availability } = useMoneyData();
  return availability === 'saved-view' || availability === 'stale-saved-view';
}

/** What a page leaves free under its header while the strip is there. */
export function useSavedViewRoom() {
  return useIsSavedView() ? 44 : 0;
}

export function SavedViewStrip() {
  const { availability, home, reload } = useMoneyData();
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  if (!useIsSavedView()) return null;

  const stale = availability === 'stale-saved-view';
  const state = t(stale ? 'staleSavedView' : 'savedView');
  const calculatedAt = home?.snapshot?.calculatedAt;
  const label = calculatedAt ? t('fromYourMac', { when: when(new Date(calculatedAt)) }) : state;
  const color = stale ? colors.warning : colors.muted;

  return (
    <View
      accessibilityRole="alert"
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + HEADER_ROW }]}
    >
      <ScaleButton
        accessibilityLabel={[state, calculatedAt ? label : null, t('tryAgain')]
          .filter(Boolean)
          .join(', ')}
        hitSlop={6}
        onPress={() => void reload()}
      >
        <GlassChrome style={styles.strip}>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.text, { color }]}>
            {label}
          </Text>
          <SymbolView name="arrow.clockwise" size={13} weight="semibold" tintColor={color} />
        </GlassChrome>
      </ScaleButton>
    </View>
  );
}

function when(date: Date) {
  const locale = currentLocale();
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === new Date().toDateString()) return t('savedToday', { time });
  if (date.toDateString() === yesterday.toDateString()) return t('savedYesterday', { time });
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date);
  return `${day}, ${time}`;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', start: 16, end: 16, alignItems: 'center' },
  strip: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  text: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
});
