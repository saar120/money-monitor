import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { I18nManager, Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';

/** A two or three way switch: the raised part slides under the chosen text or symbol. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: readonly { value: T; label: string; icon?: SFSymbol }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  const colors = useAppColors();
  const dark = useColorScheme() === 'dark';
  const reduced = useReducedMotion();
  // Every part is as wide as the widest.
  const [width, setWidth] = useState(0);
  const index = options.findIndex((option) => option.value === value);
  const offset = useSharedValue(0);
  useEffect(() => {
    const target = index * width * (I18nManager.isRTL ? -1 : 1);
    offset.set(reduced ? target : withTiming(target, { duration: 180 }));
  }, [index, width, offset, reduced]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.track, { backgroundColor: colors.fill }]}
      testID={testID}
    >
      {width ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            { width, backgroundColor: dark ? 'rgba(255, 255, 255, 0.2)' : colors.raised },
            slide,
          ]}
        />
      ) : null}
      {options.map((option) => {
        const tint = option.value === value ? colors.ink : colors.muted;
        return (
          <Pressable
            key={option.value}
            accessibilityLabel={option.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: option.value === value }}
            hitSlop={{ top: 8, bottom: 8 }}
            onLayout={(event) => {
              const next = Math.ceil(event.nativeEvent.layout.width);
              setWidth((current) => Math.max(current, next));
            }}
            onPress={() => onChange(option.value)}
            style={[styles.part, { minWidth: width || 42 }]}
            testID={testID ? `${testID}-${option.value}` : undefined}
          >
            {option.icon ? (
              <SymbolView name={option.icon} size={17} tintColor={tint} />
            ) : (
              <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color: tint }]}>
                {option.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', height: 34, borderRadius: 17, padding: 2 },
  thumb: {
    position: 'absolute',
    top: 2,
    start: 2,
    height: 30,
    borderRadius: 15,
    boxShadow: '0 1px 4px rgba(14, 15, 18, 0.14)',
  },
  part: { height: 30, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 14, fontWeight: '600' },
});
