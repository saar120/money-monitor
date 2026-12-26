import * as Haptics from 'expo-haptics';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { spring } from '@/design/tokens';
import { useAppColors } from '@/theme';

/** A status as a sticker that pops in; `success` also taps once when it appears. */
export function EmblemSticker({
  symbol,
  tint,
  success = false,
}: {
  symbol: SFSymbol;
  tint: string;
  success?: boolean;
}) {
  const colors = useAppColors();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (success) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [success]);

  return (
    <Animated.View
      accessibilityElementsHidden
      entering={
        reduced
          ? undefined
          : ZoomIn.springify().stiffness(spring.pop.stiffness).damping(spring.pop.damping)
      }
      style={[styles.sticker, { backgroundColor: tint, borderColor: colors.raised }]}
    >
      <SymbolView name={symbol} size={40} weight="bold" tintColor={colors.canvas} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sticker: {
    width: 90,
    height: 90,
    borderRadius: 32,
    borderCurve: 'continuous',
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-4deg' }],
  },
});
