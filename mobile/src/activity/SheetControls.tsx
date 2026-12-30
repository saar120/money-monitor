import { SymbolView } from 'expo-symbols';
import { StyleSheet, TextInput, View } from 'react-native';
import { GlassButton } from '@/design/GlassButton';
import { Text } from '@/LocalizedText';
import { t, useLanguage } from '@/localization';
import { useAppColors } from '@/theme';

export function SheetHeading({
  title,
  onClose,
  onBack,
}: {
  title: string;
  onClose: () => void;
  onBack?: () => void;
}) {
  const colors = useAppColors();
  const { language } = useLanguage();
  return (
    <View style={styles.header}>
      {onBack && (
        <GlassButton
          icon={language === 'he' ? 'chevron.right' : 'chevron.left'}
          accessibilityLabel={t('filters')}
          onPress={onBack}
        />
      )}
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.3}
        numberOfLines={1}
        style={[styles.title, { color: colors.ink }]}
      >
        {title}
      </Text>
      <GlassButton icon="xmark" accessibilityLabel={t('cancel')} onPress={onClose} />
    </View>
  );
}

export function SheetSearch({
  label,
  query,
  onChange,
  testID,
}: {
  label: string;
  query: string;
  onChange: (query: string) => void;
  testID?: string;
}) {
  const colors = useAppColors();
  const { language } = useLanguage();
  return (
    <View style={[styles.search, { backgroundColor: colors.fill }]}>
      <SymbolView name="magnifyingglass" size={17} tintColor={colors.muted} />
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        style={[
          styles.input,
          {
            color: colors.ink,
            textAlign: language === 'he' ? 'right' : 'left',
            writingDirection: language === 'he' ? 'rtl' : 'ltr',
          },
        ]}
        testID={testID}
        value={query}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  header: {
    height: 64,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: { flex: 1, fontSize: 21, lineHeight: 26, fontWeight: '700' },
  search: {
    marginHorizontal: 20,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: { flex: 1, height: 44, fontSize: 17 },
});
