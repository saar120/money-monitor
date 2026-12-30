import { useEffect, useRef } from 'react';
import {
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '../LocalizedText';
import { useAppColors } from '../theme';
import {
  Figure,
  resolveHeroMetrics,
  type FigureSize,
  type FigureTone,
  figureJustify,
  type FigureAlign,
} from './Figure';
import { formatFigureParts, spring } from './tokens';

export interface RollingFigureProps {
  value: number;
  currencyCode?: string;
  size?: FigureSize;
  tone?: FigureTone;
  decimals?: 0 | 2;
  sign?: 'auto' | 'always' | 'never';
  align?: FigureAlign;
  /** Cut immediately without rolling (e.g. while scrubbing a chart). */
  instant?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

interface RollingCharProps {
  char: string;
  direction: 1 | -1;
  delayMs: number;
  lineHeight: number;
  instant: boolean;
  style: StyleProp<TextStyle>;
  maxFontSizeMultiplier: number;
}

function RollingChar({
  char,
  direction,
  delayMs,
  lineHeight,
  instant,
  style,
  maxFontSizeMultiplier,
}: RollingCharProps) {
  const prevCharRef = useRef(char);
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (prevCharRef.current === char) return;
    prevCharRef.current = char;
    if (instant) {
      translateY.set(0);
      opacity.set(1);
      return;
    }
    translateY.set(direction * Math.round(lineHeight * 0.68));
    opacity.set(0.15);
    translateY.set(withDelay(delayMs, withSpring(0, spring.settle)));
    opacity.set(withDelay(delayMs, withTiming(1, { duration: 160 })));
  }, [char, delayMs, direction, instant, lineHeight, opacity, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
    opacity: opacity.get(),
  }));

  return (
    <View style={[styles.slot, { height: lineHeight }]}>
      <Animated.View style={animatedStyle}>
        <Text
          allowFontScaling
          maxFontSizeMultiplier={maxFontSizeMultiplier}
          numberOfLines={1}
          style={style}
        >
          {char}
        </Text>
      </Animated.View>
    </View>
  );
}

/**
 * Large monetary figure whose changed digits roll vertically on the UI thread (up when growing,
 * down when shrinking, right-to-left stagger 18ms). Unchanged digits stand completely still.
 * Falls back to an instant cut under Reduce Motion or when `instant` is set (scrubbing).
 */
export function RollingFigure(props: RollingFigureProps) {
  const {
    value,
    currencyCode = 'ILS',
    size = 'hero',
    tone = 'default',
    decimals = 2,
    sign = 'auto',
    align = 'center',
    instant = false,
    style,
    textStyle,
    testID,
    accessibilityLabel,
  } = props;

  const colors = useAppColors();
  const reduced = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const prevValueRef = useRef(value);
  const direction: 1 | -1 = value >= prevValueRef.current ? 1 : -1;

  useEffect(() => {
    prevValueRef.current = value;
  }, [value]);

  const cut = instant || reduced || fontScale >= 1.25;
  if (cut || size === 'sm' || size === 'row') {
    return (
      <Figure
        value={value}
        currencyCode={currencyCode}
        size={size}
        tone={tone}
        decimals={decimals}
        sign={sign}
        align={align}
        style={style}
        textStyle={textStyle}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }

  const parts = formatFigureParts(value, currencyCode, { decimals, sign });
  const isLarge = size === 'hero' || size === 'sheet' || size === 'lg';
  const metrics =
    size === 'hero'
      ? resolveHeroMetrics(parts.digitCount, parts.text.length)
      : size === 'sheet'
        ? { fontSize: 60, lineHeight: 66, letterSpacing: -2.8 }
        : size === 'lg'
          ? { fontSize: 44, lineHeight: 50, letterSpacing: -1.85 }
          : { fontSize: 28, lineHeight: 34, letterSpacing: -0.95 };

  const inkColor =
    tone === 'positive'
      ? colors.positive
      : tone === 'warning'
        ? colors.warning
        : tone === 'critical'
          ? colors.critical
          : tone === 'muted'
            ? colors.muted
            : colors.ink;

  const secondarySize = Math.round(metrics.fontSize * (isLarge ? 0.46 : 0.5));
  const secondaryLine = Math.round(secondarySize * 1.18);
  const secondaryColor =
    tone === 'critical' || tone === 'positive' || tone === 'warning' ? inkColor : colors.ghost;
  const secondaryOpacity =
    tone === 'critical' || tone === 'positive' || tone === 'warning' ? 0.75 : 1;

  const intChars = [...parts.integer];
  const decChars = parts.decimals ? [...parts.decimals] : [];
  const totalSlots = intChars.length + decChars.length;

  const justifyContent = figureJustify(align);

  const mainCharStyle: StyleProp<TextStyle> = [
    styles.char,
    {
      color: inkColor,
      fontSize: metrics.fontSize,
      lineHeight: metrics.lineHeight,
      letterSpacing: metrics.letterSpacing / Math.max(1, intChars.length),
      fontWeight: isLarge ? '700' : '600',
    },
    textStyle,
  ];

  const decCharStyle: StyleProp<TextStyle> = [
    styles.char,
    {
      color: secondaryColor,
      opacity: secondaryOpacity,
      fontSize: secondarySize,
      lineHeight: secondaryLine,
      letterSpacing: -0.4,
      fontWeight: '600',
    },
  ];

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? parts.text}
      style={[styles.row, { justifyContent }, style]}
      testID={testID}
    >
      {parts.sign ? (
        <Text
          maxFontSizeMultiplier={1.35}
          style={[
            styles.char,
            {
              color: inkColor,
              fontSize: Math.round(metrics.fontSize * 0.72),
              lineHeight: metrics.lineHeight,
              fontWeight: '700',
            },
          ]}
        >
          {parts.sign}
        </Text>
      ) : null}

      <Text
        maxFontSizeMultiplier={1.35}
        style={[
          styles.symbol,
          {
            color: isLarge ? secondaryColor : colors.faint,
            opacity: secondaryOpacity,
            fontSize: secondarySize,
            lineHeight: secondaryLine,
            marginEnd: Math.round(metrics.fontSize * 0.08),
          },
        ]}
      >
        {parts.symbol}
      </Text>

      <View style={styles.digitsGroup}>
        {intChars.map((ch, idx) => {
          const fromRight = totalSlots - 1 - idx;
          const isDigit = /\d/.test(ch);
          if (!isDigit) {
            return (
              <Text key={`sep-${fromRight}`} maxFontSizeMultiplier={1.35} style={mainCharStyle}>
                {ch}
              </Text>
            );
          }
          return (
            <RollingChar
              key={`int-${fromRight}`}
              char={ch}
              direction={direction}
              delayMs={fromRight * 18}
              lineHeight={metrics.lineHeight}
              instant={cut}
              style={mainCharStyle}
              maxFontSizeMultiplier={1.35}
            />
          );
        })}
      </View>

      {decChars.length > 0 ? (
        <View style={styles.decimalsGroup}>
          {decChars.map((ch, idx) => {
            const fromRight = decChars.length - 1 - idx;
            if (ch === '.') {
              return (
                <Text key="dot" maxFontSizeMultiplier={1.35} style={decCharStyle}>
                  .
                </Text>
              );
            }
            return (
              <RollingChar
                key={`dec-${fromRight}`}
                char={ch}
                direction={direction}
                delayMs={fromRight * 18}
                lineHeight={secondaryLine}
                instant={cut}
                style={decCharStyle}
                maxFontSizeMultiplier={1.35}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    direction: 'ltr',
    alignItems: 'baseline',
  },
  digitsGroup: {
    flexDirection: 'row',
    direction: 'ltr',
    alignItems: 'baseline',
  },
  decimalsGroup: {
    flexDirection: 'row',
    direction: 'ltr',
    alignItems: 'baseline',
  },
  slot: {
    overflow: 'hidden',
    justifyContent: 'center',
  },
  char: {
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  symbol: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
});
