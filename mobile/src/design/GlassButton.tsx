import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import {
  Pressable,
  Platform,
  StyleSheet,
  View,
  useColorScheme,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withTiming,
} from 'react-native-reanimated';
import { useAppColors } from '@/theme';
import { Text } from '@/LocalizedText';

export function GlassChrome({
  children,
  style,
}: {
  children: React.ReactNode;
  style: StyleProp<ViewStyle>;
}) {
  const colors = useAppColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const supportsGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();

  if (supportsGlass) {
    return (
      <GlassView
        colorScheme={scheme}
        glassEffectStyle="regular"
        tintColor={colors.glass}
        style={style}
      >
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        style,
        {
          backgroundColor: colors.glass,
          borderColor: colors.glassBorder,
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      {children}
    </View>
  );
}

export function ScaleButton({
  children,
  containerStyle,
  ...props
}: Omit<PressableProps, 'onPressIn' | 'onPressOut' | 'children'> & {
  children: React.ReactNode;
  /** Its place in the parent, such as flex; `style` is the look of the button. */
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={[containerStyle, motion, props.disabled && styles.dim]}>
      <Pressable
        accessibilityRole="button"
        {...props}
        onPressIn={() => {
          if (!reduced) scale.set(withTiming(0.97, { duration: 90 }));
        }}
        onPressOut={() => scale.set(withTiming(1, { duration: 160 }))}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function GlassButton({
  icon,
  children,
  accessibilityLabel,
  ...props
}: Pick<
  PressableProps,
  'onPress' | 'onLongPress' | 'disabled' | 'testID' | 'hitSlop' | 'accessibilityLabel'
> & { icon?: SFSymbol; children?: React.ReactNode }) {
  const { ink } = useAppColors();
  return (
    <ScaleButton
      {...props}
      accessibilityLabel={
        accessibilityLabel ?? (typeof children === 'string' ? children : undefined)
      }
    >
      <GlassChrome style={[styles.glass, children ? styles.pill : styles.round]}>
        {icon ? <SymbolView name={icon} size={children ? 16 : 19} tintColor={ink} /> : null}
        {typeof children === 'string' ? (
          <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color: ink }]}>
            {children}
          </Text>
        ) : (
          children
        )}
      </GlassChrome>
    </ScaleButton>
  );
}
const styles = StyleSheet.create({
  glass: {
    height: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  pill: { paddingHorizontal: 14 },
  round: { width: 44 },
  label: { fontSize: 16, fontWeight: '600' },
  dim: { opacity: 0.45 },
});
