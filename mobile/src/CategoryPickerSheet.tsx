import { t } from './localization';
import { categoryLabel } from './translations';
import { Text } from './LocalizedText';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors } from './theme';
import { Mark } from '@/design/Mark';
import { useCategoryColor } from '@/activity/category-colors';
import { SheetHeading, SheetSearch } from '@/activity/SheetControls';

let recentCategories: string[] = [];

export function CategoryPickerSheet({
  categories,
  onClose,
  onSelect,
  selected,
  title = t('chooseCategory'),
  visible,
}: {
  categories: string[];
  onClose: () => void;
  onSelect: (category: string) => void;
  selected?: string;
  title?: string;
  visible: boolean;
}) {
  const colors = useAppColors();

  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const colorFor = useCategoryColor();
  const columns = useWindowDimensions().fontScale >= 1.4 ? 3 : 4;
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);
  const normalized = query.trim().toLocaleLowerCase();
  const available = new Set(categories);
  const recent = normalized ? [] : recentCategories.filter((name) => available.has(name));
  const rest = [...available].filter(
    (name) =>
      !recent.includes(name) &&
      (!normalized ||
        name.toLocaleLowerCase().includes(normalized) ||
        categoryLabel(name).toLocaleLowerCase().includes(normalized)),
  );
  if (!normalized && selected && rest.includes(selected)) {
    rest.splice(rest.indexOf(selected), 1);
    rest.unshift(selected);
  }
  function select(name: string) {
    recentCategories = [name, ...recentCategories.filter((item) => item !== name)].slice(0, 4);
    void Haptics.selectionAsync();
    onSelect(name);
  }
  function grid(names: string[]) {
    return (
      <View style={styles.grid}>
        {names.map((name) => (
          <CategoryCell
            key={name}
            name={name}
            color={colorFor(name)}
            selected={selected === name}
            columns={columns}
            onSelect={select}
          />
        ))}
      </View>
    );
  }
  return (
    <Modal
      allowSwipeDismissal
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={onClose}
      presentationStyle="pageSheet"
      visible={visible}
    >
      <View
        style={[styles.sheet, { backgroundColor: colors.raised }]}
        testID="category-picker-sheet"
      >
        <SheetHeading title={title} onClose={onClose} />
        <SheetSearch
          label={t('searchCategories')}
          query={query}
          onChange={setQuery}
          testID="category-search"
        />
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) }]}
        >
          {recent.length > 0 && grid(recent)}
          {rest.length > 0 && grid(rest)}
          {!recent.length && !rest.length && (
            <Text style={[styles.empty, { color: colors.muted }]}>{t('noMatchingCategory')}</Text>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function CategoryCell({
  name,
  color,
  selected,
  columns,
  onSelect,
}: {
  name: string;
  color: string;
  selected: boolean;
  columns: number;
  onSelect: (name: string) => void;
}) {
  const colors = useAppColors();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const label = categoryLabel(name);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={`category-option-${name}`}
      onPress={() => onSelect(name)}
      onPressIn={() => {
        if (!reduced) scale.value = withTiming(0.94, { duration: 90 });
      }}
      onPressOut={() => {
        if (!reduced) scale.value = withTiming(1, { duration: 160 });
      }}
      style={[styles.cell, { width: `${100 / columns}%` }]}
    >
      <Animated.View style={motion}>
        {selected && <View style={[styles.ring, { borderColor: colors.ink }]} />}
        <Mark name={name} category={name} categoryColor={color} size={56} />
      </Animated.View>
      <Text
        numberOfLines={2}
        style={[styles.name, { color: colors.ink, fontWeight: selected ? '700' : '500' }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { paddingTop: 24, paddingHorizontal: 12, gap: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  cell: { alignItems: 'center', gap: 10, paddingHorizontal: 2 },
  ring: {
    position: 'absolute',
    top: -6,
    start: -6,
    width: 68,
    height: 68,
    borderWidth: 3,
    borderRadius: 25,
    borderCurve: 'continuous',
  },
  name: { fontSize: 13, lineHeight: 16, textAlign: 'center' },
  empty: { fontSize: 15, textAlign: 'center' },
});
