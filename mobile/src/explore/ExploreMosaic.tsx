import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition } from 'react-native-reanimated';
import { categorySymbolName } from '@/design/Mark';
import { Mosaic, type MosaicItem } from '@/design/Mosaic';
import { layoutMosaic } from '@/design/squarify';
import { formatFigureParts, tone, tones } from '@/design/tokens';
import { LARGE_TEXT } from '@/ListRow';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';

const HEIGHT = 240;
const move = LinearTransition.duration(260).easing(Easing.inOut(Easing.ease));

/**
 * Every category as a tile; tiles travel to their new place when the month changes. At large text
 * sizes it is `Mosaic`'s list of rows.
 */
export function ExploreMosaic({
  items,
  total,
  currencyCode,
  onPressItem,
}: {
  items: readonly MosaicItem[];
  total: number;
  currencyCode: string;
  onPressItem: (item: MosaicItem) => void;
}) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  if (!items.length) return null;
  if (fontScale >= LARGE_TEXT) {
    return (
      <View style={styles.rows}>
        <Mosaic
          currencyCode={currencyCode}
          items={items}
          onPressItem={onPressItem}
          otherLabel={t('other')}
          testID="explore-mosaic"
          total={total}
        />
      </View>
    );
  }
  const { rects } = layoutMosaic(items, width, HEIGHT, {
    gap: 6,
    minSide: 0,
    maxVisible: items.length,
  });
  return (
    <View
      style={styles.mosaic}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      testID="explore-mosaic"
    >
      {rects.map((rect) => {
        const item = rect.item as MosaicItem;
        const ink = tone(item.color, tones[scheme].tileInk);
        const amount = formatFigureParts(item.value, currencyCode, { decimals: 0 }).text;
        const named =
          rect.width >= Math.max(80, item.label.length * 8.5 + 22, amount.length * 8 + 20) &&
          rect.height >= 54;
        const priced = rect.width >= amount.length * 8 + 20 && rect.height >= 50;
        const marked = rect.width >= 24 && rect.height >= 24;
        const symbol = categorySymbolName(item.categoryKey ?? item.id);
        const radius = Math.min(20, rect.width * 0.28, rect.height * 0.28);
        return (
          <Animated.View
            key={item.id}
            entering={FadeIn.duration(160)}
            layout={move}
            style={[
              styles.tile,
              {
                start: rect.x,
                top: rect.y,
                width: rect.width,
                height: rect.height,
                borderRadius: radius,
                experimental_backgroundImage: `linear-gradient(to bottom, ${tone(item.color, tones[scheme].tileFrom)}, ${tone(item.color, tones[scheme].tileTo)})`,
              },
            ]}
          >
            <Pressable
              accessibilityLabel={`${item.label}, ${amount}, ${Math.round((item.value / Math.max(1, total)) * 100)}%`}
              accessibilityRole="button"
              onPress={() => onPressItem(item)}
              style={({ pressed }) => [
                styles.face,
                !named && !priced && styles.center,
                { opacity: pressed ? 0.6 : 1 },
              ]}
              testID={`explore-tile-${item.id}`}
            >
              {named ? (
                <>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[styles.name, { color: ink }]}
                  >
                    {item.label}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[styles.amount, { color: ink }]}
                  >
                    {amount}
                  </Text>
                </>
              ) : marked && symbol ? (
                <>
                  <SymbolView name={symbol} size={15} tintColor={ink} />
                  {priced ? (
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[styles.amount, { color: ink }]}
                    >
                      {amount}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  mosaic: { height: HEIGHT, marginHorizontal: 8 },
  rows: { paddingHorizontal: 20 },
  tile: { position: 'absolute', overflow: 'hidden', borderCurve: 'continuous' },
  face: { flex: 1, padding: 8, alignItems: 'flex-start', gap: 2 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 0 },
  name: { fontSize: 15, lineHeight: 19, fontWeight: '600' },
  amount: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
});
