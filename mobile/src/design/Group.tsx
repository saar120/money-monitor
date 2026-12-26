import { Children, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { DirectionalChevron } from '@/DirectionalChevron';
import { LARGE_TEXT } from '@/ListRow';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';

export function Group({ children }: { children: ReactNode }) {
  const colors = useAppColors();
  return (
    <View style={[styles.group, { backgroundColor: colors.fill }]}>
      {Children.toArray(children).map((child, i) => (
        <View key={i}>
          {i > 0 ? <View style={[styles.line, { backgroundColor: colors.line }]} /> : null}
          {child}
        </View>
      ))}
    </View>
  );
}

export function GroupRow({
  label,
  value,
  dot,
  onPress,
  disabled,
  chevron = !!onPress,
  faint,
  children,
  testID,
  accessibilityLabel,
}: {
  label: string;
  value?: string;
  dot?: string | null;
  onPress?: () => void;
  disabled?: boolean;
  chevron?: boolean;
  faint?: boolean;
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const colors = useAppColors();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const reduced = useReducedMotion();
  const content = (
    <>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <View style={[styles.value, large && styles.wide]}>
        {dot ? (
          <Animated.View
            key={dot}
            entering={reduced ? undefined : FadeIn.duration(160)}
            exiting={reduced ? undefined : FadeOut.duration(160)}
            style={[styles.dot, { backgroundColor: dot }]}
          />
        ) : null}
        {value !== undefined ? (
          <Text
            numberOfLines={2}
            style={[
              styles.label,
              { color: faint ? colors.faint : colors.ink, fontWeight: faint ? '400' : '600' },
            ]}
          >
            {value}
          </Text>
        ) : null}
        {children}
        {chevron ? (
          <DirectionalChevron direction="forward" size={13} tintColor={colors.faint} />
        ) : null}
      </View>
    </>
  );
  const row = [styles.row, large && styles.large, disabled && styles.dim];
  return onPress ? (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [label, value].filter(Boolean).join(', ')}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [row, pressed && { backgroundColor: colors.press }]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={row} testID={testID}>
      {content}
    </View>
  );
}
const styles = StyleSheet.create({
  group: { marginTop: 12, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden' },
  line: { position: 'absolute', top: 0, start: 18, end: 14, height: StyleSheet.hairlineWidth },
  row: {
    minHeight: 50,
    paddingStart: 18,
    paddingEnd: 14,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  large: { flexDirection: 'column', alignItems: 'flex-start', gap: 4, paddingVertical: 12 },
  label: { fontSize: 17, lineHeight: 22, flexShrink: 1 },
  value: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    justifyContent: 'flex-end',
  },
  wide: { justifyContent: 'flex-start' },
  dot: { width: 12, height: 12, borderRadius: 4.5 },
  dim: { opacity: 0.45 },
});
