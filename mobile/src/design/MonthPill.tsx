import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { ActionSheetIOS, Pressable, StyleSheet } from 'react-native';
import { currentLocale } from '@/locale-state';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';
import { GlassButton } from './GlassButton';

type MonthChoice = {
  month: string;
  months: readonly string[];
  onSelect: (month: string) => void;
  testID: string;
};

export function monthName(month: string, year?: 'numeric') {
  return new Intl.DateTimeFormat(currentLocale(), { month: 'long', year, timeZone: 'UTC' }).format(
    new Date(`${month}-01T12:00:00Z`),
  );
}

/** The native month menu, newest first. */
export function openMonthMenu({ month, months, onSelect }: Omit<MonthChoice, 'testID'>) {
  const newest = [...new Set([month, ...months])].sort().reverse();
  const options = [...newest.map((item) => monthName(item, 'numeric')), t('cancel')];
  ActionSheetIOS.showActionSheetWithOptions(
    { title: t('chooseMonth'), options, cancelButtonIndex: options.length - 1 },
    (index) => {
      const picked = newest[index];
      if (!picked || picked === month) return;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onSelect(picked);
    },
  );
}

/** The month as a page header's title. */
export function MonthTitle({ testID, ...choice }: MonthChoice) {
  const colors = useAppColors();
  return (
    <Pressable
      accessibilityLabel={monthName(choice.month)}
      accessibilityRole="button"
      hitSlop={12}
      onPress={() => openMonthMenu(choice)}
      style={({ pressed }) => [styles.title, { opacity: pressed ? 0.6 : 1 }]}
      testID={testID}
    >
      <Text maxFontSizeMultiplier={1.3} style={[styles.titleText, { color: colors.ink }]}>
        {monthName(choice.month)}
      </Text>
      <SymbolView name="chevron.down" size={11} tintColor={colors.muted} />
    </Pressable>
  );
}

/** The month as a glass pill beside a page title; the year shows when it is not `today`'s. */
export function MonthPill({ testID, today, ...choice }: MonthChoice & { today: string }) {
  const colors = useAppColors();
  const label = monthName(
    choice.month,
    choice.month.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  );
  return (
    <GlassButton accessibilityLabel={label} onPress={() => openMonthMenu(choice)} testID={testID}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.pillText, { color: colors.ink }]}>
        {label}
      </Text>
      <SymbolView name="chevron.down" size={11} tintColor={colors.muted} />
    </GlassButton>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { fontSize: 17, fontWeight: '600' },
  pillText: { fontSize: 16, fontWeight: '600' },
});
