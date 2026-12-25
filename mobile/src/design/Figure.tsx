import {
  I18nManager,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Text } from '../LocalizedText';
import { useAppColors } from '../theme';
import { formatFigureParts } from './tokens';

export type FigureSize = 'hero' | 'sheet' | 'lg' | 'md' | 'sm' | 'row';
export type FigureTone = 'default' | 'positive' | 'warning' | 'critical' | 'muted';

export type FigureAlign = 'start' | 'center' | 'end';

export interface FigureProps {
  value: number;
  currencyCode?: string;
  size?: FigureSize;
  tone?: FigureTone;
  decimals?: 0 | 2;
  sign?: 'auto' | 'always' | 'never';
  align?: FigureAlign;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

/** An amount always reads left to right, so its container does not mirror by itself. */
export function figureJustify(align: FigureAlign): 'flex-start' | 'center' | 'flex-end' {
  if (align === 'center') return 'center';
  return (align === 'end') !== I18nManager.isRTL ? 'flex-end' : 'flex-start';
}

export function resolveHeroMetrics(digitCount: number, textLength: number) {
  if (textLength > 15) return { fontSize: 44, lineHeight: 50, letterSpacing: -1.85 };
  if (digitCount >= 9 || textLength > 12) {
    return { fontSize: 56, lineHeight: 62, letterSpacing: -2.6 };
  }
  return { fontSize: 68, lineHeight: 72, letterSpacing: -3.4 };
}

export function Figure({
  value,
  currencyCode = 'ILS',
  size = 'hero',
  tone = 'default',
  decimals = 2,
  sign = 'auto',
  align = 'start',
  style,
  textStyle,
  testID,
  accessibilityLabel,
}: FigureProps) {
  const colors = useAppColors();
  const parts = formatFigureParts(value, currencyCode, { decimals, sign });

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

  const isLarge = size === 'hero' || size === 'sheet' || size === 'lg';
  const isMedium = size === 'md';

  const metrics =
    size === 'hero'
      ? resolveHeroMetrics(parts.digitCount, parts.text.length)
      : size === 'sheet'
        ? { fontSize: 60, lineHeight: 66, letterSpacing: -2.8 }
        : size === 'lg'
          ? { fontSize: 44, lineHeight: 50, letterSpacing: -1.85 }
          : size === 'md'
            ? { fontSize: 28, lineHeight: 34, letterSpacing: -0.95 }
            : size === 'sm'
              ? { fontSize: 19, lineHeight: 25, letterSpacing: -0.48 }
              : { fontSize: 17, lineHeight: 22, letterSpacing: -0.17 };

  const mainWeight: TextStyle['fontWeight'] = isLarge ? '700' : '600';
  const secondaryScale = isLarge ? 0.46 : isMedium ? 0.5 : 1;
  const secondarySize = Math.round(metrics.fontSize * secondaryScale);
  const secondaryWeight: TextStyle['fontWeight'] = isLarge || isMedium ? '600' : '500';

  const symbolColor =
    tone === 'critical' || tone === 'positive' || tone === 'warning'
      ? inkColor
      : isLarge
        ? colors.ghost
        : colors.faint;
  const decimalColor =
    tone === 'critical' || tone === 'positive' || tone === 'warning'
      ? inkColor
      : isLarge || isMedium
        ? colors.ghost
        : colors.faint;

  const maxMultiplier = size === 'hero' || size === 'sheet' ? 1.35 : size === 'lg' ? 1.35 : 1.45;
  const justifyContent = figureJustify(align);

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? parts.text}
      style={[styles.container, { justifyContent }, style]}
      testID={testID}
    >
      <Text
        adjustsFontSizeToFit={size === 'hero' || size === 'sheet'}
        minimumFontScale={0.75}
        maxFontSizeMultiplier={maxMultiplier}
        numberOfLines={1}
        style={[
          styles.text,
          {
            color: inkColor,
            fontSize: metrics.fontSize,
            lineHeight: metrics.lineHeight,
            letterSpacing: metrics.letterSpacing,
            fontWeight: mainWeight,
          },
          textStyle,
        ]}
      >
        {'\u2066'}
        {parts.sign ? (
          <Text
            style={{
              color: inkColor,
              fontSize: isLarge ? Math.round(metrics.fontSize * 0.72) : metrics.fontSize,
              fontWeight: mainWeight,
              letterSpacing: 0,
            }}
          >
            {parts.sign}
          </Text>
        ) : null}
        <Text
          style={{
            color: symbolColor,
            fontSize: secondarySize,
            fontWeight: secondaryWeight,
            letterSpacing: -0.4,
            opacity: tone === 'critical' || tone === 'positive' || tone === 'warning' ? 0.75 : 1,
          }}
        >
          {isLarge ? `${parts.symbol}\u200A` : parts.symbol}
        </Text>
        {parts.integer}
        {parts.decimals ? (
          <Text
            style={{
              color: decimalColor,
              fontSize: secondarySize,
              fontWeight: secondaryWeight,
              letterSpacing: -0.4,
              opacity: tone === 'critical' || tone === 'positive' || tone === 'warning' ? 0.75 : 1,
            }}
          >
            {parts.decimals}
          </Text>
        ) : null}
        {'\u2069'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    direction: 'ltr',
    alignItems: 'baseline',
  },
  text: {
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
});
