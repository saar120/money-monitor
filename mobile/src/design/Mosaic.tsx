import { Canvas, LinearGradient, RoundedRect, vec } from '@shopify/react-native-skia';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  I18nManager,
  Pressable,
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { LARGE_TEXT } from '@/ListRow';
import { Text } from '../LocalizedText';
import { useAppColors } from '../theme';
import { Figure } from './Figure';
import { categorySymbolName, Mark } from './Mark';
import { layoutMosaic } from './squarify';
import { formatFigureParts, NEUTRAL_MARK_BG, tone, tones } from './tokens';

export interface MosaicItem {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly color: string;
  readonly categoryKey?: string;
}

export interface MosaicProps {
  items: readonly MosaicItem[];
  total: number;
  currencyCode?: string;
  height?: number;
  otherLabel: string;
  onPressItem?: (item: MosaicItem) => void;
  onPressOther?: (folded: readonly MosaicItem[]) => void;
  testID?: string;
}

/**
 * Squarified category mosaic in tinted tile tones (`tone()`).
 * Automatically falls back to accessible rows at accessibility text sizes (`fontScale >= 1.4`)
 * so labels and amounts never clip.
 */
export function Mosaic({
  items,
  total,
  currencyCode = 'ILS',
  height = 210,
  otherLabel,
  onPressItem,
  onPressOther,
  testID,
}: MosaicProps) {
  const colors = useAppColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  // The layout counts from the reading side, like `start`. The canvas knows only left and right.
  const physicalX = (rect: { x: number; width: number }) =>
    I18nManager.isRTL ? width - rect.x - rect.width : rect.x;
  const safeTotal = Math.max(1, total);

  if (items.length === 0) return null;

  // Accessibility text sizes: fall back to clean full-width rows so tiles never clip.
  if (fontScale >= LARGE_TEXT) {
    return (
      <View style={styles.a11yList} testID={testID}>
        {items.map((item) => {
          const share = Math.round((item.value / safeTotal) * 100);
          const formatted = formatFigureParts(item.value, currencyCode, { decimals: 0 }).text;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.label}, ${formatted}, ${share}%`}
              onPress={() => onPressItem?.(item)}
              style={({ pressed }) => [
                styles.a11yRow,
                { backgroundColor: pressed ? colors.press : 'transparent' },
              ]}
              testID={`home-category-${item.id}`}
            >
              <Mark
                name={item.label}
                category={item.categoryKey ?? item.id}
                categoryColor={item.color}
                size={36}
              />
              <View style={styles.a11yCopy}>
                <Text
                  maxFontSizeMultiplier={1.65}
                  style={[styles.a11yTitle, { color: colors.ink }]}
                  numberOfLines={2}
                >
                  {item.label}
                </Text>
                <Text
                  maxFontSizeMultiplier={1.5}
                  style={[styles.a11yShare, { color: colors.muted }]}
                >
                  {`${share}%`}
                </Text>
              </View>
              <Figure value={item.value} currencyCode={currencyCode} size="row" decimals={0} />
            </Pressable>
          );
        })}
      </View>
    );
  }

  const laidOut =
    width > 0
      ? layoutMosaic(items, width, height, {
          gap: 6,
          minSide: 44,
          maxVisible: 8,
        })
      : null;

  return (
    <View
      style={[styles.canvasWrap, { height }]}
      onLayout={(event) => {
        const nextWidth = Math.round(event.nativeEvent.layout.width);
        if (nextWidth > 0 && nextWidth !== width) setWidth(nextWidth);
      }}
      testID={testID}
    >
      {laidOut && width > 0 ? (
        <>
          <Canvas style={[StyleSheet.absoluteFill, { width, height }]} pointerEvents="none">
            {laidOut.rects.map((rect) => {
              const isOther = rect.item.id === '__other__';
              const baseColor = isOther ? NEUTRAL_MARK_BG : (rect.item as MosaicItem).color;
              const from = tone(baseColor, tones[scheme].tileFrom);
              const to = tone(baseColor, tones[scheme].tileTo);
              const radius = Math.min(20, rect.width * 0.28, rect.height * 0.28);
              return (
                <RoundedRect
                  key={rect.item.id}
                  x={physicalX(rect)}
                  y={rect.y}
                  width={rect.width}
                  height={rect.height}
                  r={radius}
                >
                  <LinearGradient
                    start={vec(physicalX(rect), rect.y)}
                    end={vec(physicalX(rect) + rect.width * 0.2, rect.y + rect.height)}
                    colors={[from, to]}
                  />
                </RoundedRect>
              );
            })}
          </Canvas>

          {laidOut.rects.map((rect) => {
            const isOther = rect.item.id === '__other__';
            const item = isOther ? null : (rect.item as MosaicItem);
            const label = isOther ? otherLabel : item!.label;
            const baseColor = isOther ? NEUTRAL_MARK_BG : item!.color;
            const ink = tone(baseColor, tones[scheme].tileInk);
            const share = Math.round((rect.item.value / safeTotal) * 100);
            const amountText = formatFigureParts(rect.item.value, currencyCode, {
              decimals: 0,
            }).text;
            const estimatedNameWidth = label.length * 8.5 + 24;
            const estimatedAmountWidth = amountText.length * 7.8 + 18;
            const showText =
              rect.width >= Math.max(88, estimatedNameWidth, estimatedAmountWidth) &&
              rect.height >= 58;
            const showIconAndAmount =
              !showText && rect.width >= Math.max(60, estimatedAmountWidth) && rect.height >= 52;
            const showCornerMark = !isOther && rect.width >= 104 && rect.height >= 84;
            const symbol = isOther ? 'ellipsis' : categorySymbolName(item?.categoryKey ?? item?.id);
            const radius = Math.min(20, rect.width * 0.28, rect.height * 0.28);

            return (
              <Pressable
                key={rect.item.id}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${amountText}, ${share}%`}
                onPress={() => {
                  if (isOther) onPressOther?.(laidOut.folded);
                  else if (item) onPressItem?.(item);
                }}
                testID={isOther ? 'home-category-other' : `home-category-${rect.item.id}`}
                style={({ pressed }) => [
                  styles.tile,
                  {
                    start: rect.x,
                    top: rect.y,
                    width: rect.width,
                    height: rect.height,
                    borderRadius: radius,
                    borderCurve: 'continuous',
                    borderColor:
                      scheme === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(14, 15, 18, 0.08)',
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                {showText ? (
                  <View style={styles.tileCopy}>
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[styles.tileName, { color: ink }]}
                    >
                      {label}
                    </Text>
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[styles.tileAmount, { color: ink }]}
                    >
                      {amountText}
                    </Text>
                  </View>
                ) : showIconAndAmount ? (
                  <View style={styles.compactTile}>
                    {symbol ? <SymbolView name={symbol} size={16} tintColor={ink} /> : null}
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[styles.compactAmount, { color: ink }]}
                    >
                      {amountText}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.iconOnly}>
                    {symbol ? (
                      <SymbolView name={symbol} size={18} tintColor={ink} />
                    ) : (
                      <Text allowFontScaling={false} style={[styles.tileName, { color: ink }]}>
                        {label.slice(0, 1)}
                      </Text>
                    )}
                  </View>
                )}

                {showCornerMark && item ? (
                  <View style={styles.cornerMark} pointerEvents="none">
                    <Mark
                      name={item.label}
                      category={item.categoryKey ?? item.id}
                      categoryColor={item.color}
                      size={30}
                    />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  canvasWrap: {
    position: 'relative',
    width: '100%',
  },
  tile: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  tileCopy: {
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 2,
  },
  tileName: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  tileAmount: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
    opacity: 0.78,
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  compactTile: {
    flex: 1,
    padding: 8,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  compactAmount: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  iconOnly: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerMark: {
    position: 'absolute',
    end: 10,
    bottom: 10,
  },
  a11yList: {
    gap: 4,
  },
  a11yRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  a11yCopy: {
    flex: 1,
    minWidth: 0,
  },
  a11yTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  a11yShare: {
    fontSize: 14,
    lineHeight: 18,
  },
});
