import { Canvas, RadialGradient, Rect, vec } from '@shopify/react-native-skia';
import { StyleSheet, useColorScheme, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { tone } from './tokens';

export function SheetLight({
  color,
  duration = 240,
}: {
  color?: string | null;
  duration?: number;
}) {
  const dark = useColorScheme() === 'dark';
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  if (!color) return null;
  const light = tone(color, dark ? [0.46, 0.14] : [0.84, 0.13]);
  return (
    <Animated.View
      key={light}
      pointerEvents="none"
      style={styles.light}
      entering={reduced ? undefined : FadeIn.duration(duration)}
      exiting={reduced ? undefined : FadeOut.duration(duration)}
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Rect x={0} y={0} width={width} height={360}>
          <RadialGradient
            c={vec(width / 2, -360 * 0.08)}
            r={width * 0.9 * 0.76}
            transform={[{ scaleY: 270 / (width * 0.9) }]}
            colors={[light, light + '00']}
          />
        </Rect>
      </Canvas>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  light: { position: 'absolute', top: 0, start: 0, end: 0, height: 360 },
});
