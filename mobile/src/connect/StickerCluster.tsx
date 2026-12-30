import { Canvas, Circle, RadialGradient, vec } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Sticker } from '@/design/Mark';
import { useAppColors } from '@/theme';

// Bundled brand marks: [name, start, top, size, tilt].
const STICKERS = [
  ['Netflix', 16, 18, 46, -9],
  ['Figma', 160, 14, 42, 8],
  ['Dropbox', 34, 98, 40, 6],
  ['YouTube', 148, 94, 46, -7],
  ['Spotify', 82, 38, 64, -3],
] as const;

/** Five faded stickers in a soft light; they breathe while something is loading. */
export function StickerCluster({ breathing = false }: { breathing?: boolean }) {
  const colors = useAppColors();
  const reduced = useReducedMotion();
  const breath = useSharedValue(0);

  useEffect(() => {
    if (breathing && !reduced) breath.set(withRepeat(withTiming(1, { duration: 900 }), -1, true));
    return () => {
      cancelAnimation(breath);
      breath.set(0);
    };
  }, [breath, breathing, reduced]);

  const motion = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + breath.get() * 0.06 }],
  }));

  return (
    <View accessibilityElementsHidden style={styles.box}>
      <Canvas style={styles.light}>
        <Circle cx={150} cy={130} r={130}>
          <RadialGradient
            c={vec(150, 130)}
            r={130}
            colors={[`${colors.muted}30`, `${colors.muted}00`]}
          />
        </Circle>
      </Canvas>
      <Animated.View style={[StyleSheet.absoluteFill, styles.faded, motion]}>
        {STICKERS.map(([name, start, top, size, tilt]) => (
          <View key={name} style={[styles.place, { start, top }]}>
            <Sticker name={name} size={size} tilt={tilt} surface="canvas" />
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 220, height: 150 },
  light: { position: 'absolute', start: -40, top: -55, width: 300, height: 260 },
  faded: { opacity: 0.6 },
  place: { position: 'absolute' },
});
