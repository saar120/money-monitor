import { Canvas, RadialGradient, Rect, vec } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { I18nManager, StyleSheet, useColorScheme, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { tone, tones } from './tokens';

export interface PageLightProps {
  /** Largest category colour at the start side. Omit when there is no data (no light). */
  first?: string | null;
  /** Second largest category colour faintly at the end side. */
  second?: string | null;
  /** Height of the top light band in points (default 420). */
  height?: number;
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(0, 0, 0, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Ambient top-of-page light derived from the data on screen: the largest category at the start
 * side, the second faintly at the end side. Never decorative without data. Mirrors in RTL.
 */
export function PageLight({ first, second, height = 420 }: PageLightProps) {
  const { width } = useWindowDimensions();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const reduced = useReducedMotion();
  const isRtl = I18nManager.isRTL;

  const key = `${scheme}:${first ?? ''}:${second ?? ''}`;
  const [rendered, setRendered] = useState({ key, first, second });
  const opacity = useSharedValue(first ? 1 : 0);

  useEffect(() => {
    if (!first) {
      opacity.set(reduced ? 0 : withTiming(0, { duration: 160 }));
      setRendered({ key, first: null, second: null });
      return;
    }
    setRendered({ key, first, second });
    if (reduced) {
      opacity.set(1);
    } else {
      opacity.set(0.35);
      opacity.set(
        withTiming(1, {
          duration: 240,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
        }),
      );
    }
  }, [first, key, opacity, reduced, second]);

  const fadeStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  if (!rendered.first) return null;

  const startColor = tone(rendered.first, tones[scheme].auraStart);
  const endColor = rendered.second ? tone(rendered.second, tones[scheme].auraEnd) : null;
  const startOpacity = scheme === 'dark' ? 0.56 : 0.92;
  const endOpacity = scheme === 'dark' ? 0.4 : 0.72;

  const startCenter = vec(width * (isRtl ? 0.92 : 0.08), -height * 0.08);
  const endCenter = vec(width * (isRtl ? 0.06 : 0.94), -height * 0.14);

  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { height }, fadeStyle]}>
      <Canvas style={{ width, height }}>
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient
            c={startCenter}
            r={Math.max(width * 0.88, height * 0.78)}
            colors={[
              withAlpha(startColor, startOpacity),
              withAlpha(startColor, startOpacity * 0.42),
              withAlpha(startColor, 0),
            ]}
            positions={[0, 0.46, 1]}
          />
        </Rect>
        {endColor ? (
          <Rect x={0} y={0} width={width} height={height}>
            <RadialGradient
              c={endCenter}
              r={Math.max(width * 0.72, height * 0.65)}
              colors={[
                withAlpha(endColor, endOpacity),
                withAlpha(endColor, endOpacity * 0.35),
                withAlpha(endColor, 0),
              ]}
              positions={[0, 0.45, 1]}
            />
          </Rect>
        ) : null}
      </Canvas>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
  },
});
