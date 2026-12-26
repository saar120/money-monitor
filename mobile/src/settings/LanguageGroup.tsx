import { SymbolView } from 'expo-symbols';
import { I18nManager, Pressable, StyleSheet } from 'react-native';
import { Group } from '@/design/Group';
import { t, type LanguageChoice, useLanguage } from '@/localization';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';

const choices: { value: LanguageChoice; label: 'systemDefault' | 'english' | 'hebrew' }[] = [
  { value: 'system', label: 'systemDefault' },
  { value: 'en', label: 'english' },
  { value: 'he', label: 'hebrew' },
];

export function LanguageGroup() {
  const colors = useAppColors();
  const { choice, language, setChoice } = useLanguage();
  const needsRestart = I18nManager.isRTL !== (language === 'he');

  return (
    <>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.muted }]}>
        {t('appLanguage')}
      </Text>
      <Group>
        {choices.map(({ value, label }) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: choice === value }}
            key={value}
            onPress={() => setChoice(value)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.press }]}
            testID={`language-${value}`}
          >
            <Text style={[styles.label, { color: colors.ink }]}>{t(label)}</Text>
            {choice === value ? (
              <SymbolView name="checkmark" size={16} tintColor={colors.ink} />
            ) : null}
          </Pressable>
        ))}
      </Group>
      {needsRestart ? (
        <Text style={[styles.note, { color: colors.muted }]}>
          {t('restartTheAppToApplyTheNavigationDirectionEverywhere')}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 14, lineHeight: 19, fontWeight: '600', paddingHorizontal: 18 },
  row: {
    minHeight: 50,
    paddingHorizontal: 18,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  label: { fontSize: 17, lineHeight: 22, flexShrink: 1 },
  note: { fontSize: 13, lineHeight: 19, marginTop: 10, paddingHorizontal: 18 },
});
