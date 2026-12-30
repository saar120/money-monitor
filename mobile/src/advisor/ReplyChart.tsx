import { Canvas, Circle, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { isHebrewText } from '@/advisor-content';
import { LARGE_TEXT } from '@/ListRow';
import { formatUnsignedMoney } from '@/money';
import type { AdvisorChart } from '@/mobile-api';
import { useAppColors } from '@/theme';
import { rowDirection, textAlignment } from './direction';

const HEIGHT = 120;

export function ReplyChart({ chart }: { chart: AdvisorChart }) {
  const colors = useAppColors();
  const rtl = isHebrewText(chart.title);
  // At large text the bar takes its own line, under the name and the amount.
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  // Bars already show their amounts, so their line under the title waits for a tap.
  const [selected, setSelected] = useState(chart.kind === 'line' ? chart.points.length - 1 : -1);
  const [width, setWidth] = useState(260);
  const point = chart.points[selected];
  const max = Math.max(1, ...chart.points.map((item) => item.value));
  const amount = (value: number) => formatUnsignedMoney(value, chart.currencyCode);
  const align = { textAlign: textAlignment(rtl) };

  // Skia does not mirror: a Hebrew chart is mirrored here, with the rows of buttons over it.
  const places = chart.points.map((item, index) => {
    const x =
      chart.points.length === 1
        ? width / 2
        : 8 + (index * (width - 16)) / (chart.points.length - 1);
    return { x: rtl ? width - x : x, y: 112 - (item.value / max) * 100 };
  });
  const line = Skia.PathBuilder.Make();
  const area = Skia.PathBuilder.Make();
  if (chart.kind === 'line' && places.length) {
    area.moveTo(places[0].x, HEIGHT);
    places.forEach(({ x, y }, index) => {
      if (index) line.lineTo(x, y);
      else line.moveTo(x, y);
      area.lineTo(x, y);
    });
    area.lineTo(places[places.length - 1].x, HEIGHT).close();
  }

  const bar = (value: number) => (
    <View
      style={[
        styles.track,
        large && styles.trackLarge,
        { backgroundColor: colors.fill, flexDirection: rowDirection(rtl) },
      ]}
    >
      <View
        style={[styles.bar, { width: `${(value / max) * 100}%`, backgroundColor: colors.ink }]}
      />
    </View>
  );

  return (
    <View style={styles.chart} testID="advisor-chart">
      <Text style={[styles.title, align, { color: colors.ink }]}>{chart.title}</Text>
      {point ? (
        <Text style={[styles.value, align, { color: colors.muted }]}>
          {point.label} · {amount(point.value)}
        </Text>
      ) : null}
      {chart.kind === 'line' ? (
        <View
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          style={{ height: HEIGHT }}
        >
          <Canvas style={{ width, height: HEIGHT }}>
            <Path path={area.detach()}>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, HEIGHT)}
                colors={[`${colors.ink}22`, `${colors.ink}00`]}
              />
            </Path>
            <Path
              path={line.detach()}
              color={colors.ink}
              style="stroke"
              strokeWidth={3}
              strokeCap="round"
              strokeJoin="round"
            />
            {places[selected] ? (
              <Circle cx={places[selected].x} cy={places[selected].y} r={5} color={colors.ink} />
            ) : null}
          </Canvas>
          <View style={[StyleSheet.absoluteFill, { flexDirection: rowDirection(rtl) }]}>
            {chart.points.map((item, index) => (
              <Pressable
                accessibilityLabel={`${item.label}, ${amount(item.value)}`}
                accessibilityRole="button"
                accessibilityState={{ selected: selected === index }}
                key={`${item.label}-${index}`}
                onPress={() => setSelected(index)}
                style={styles.slice}
              />
            ))}
          </View>
        </View>
      ) : (
        <View>
          {chart.points.map((item, index) => (
            <Pressable
              accessibilityLabel={`${item.label}, ${amount(item.value)}`}
              accessibilityRole="button"
              accessibilityState={{ selected: selected === index }}
              key={`${item.label}-${index}`}
              onPress={() => setSelected(index)}
              style={({ pressed }) => [
                styles.row,
                { flexDirection: rowDirection(rtl) },
                large && styles.rowLarge,
                pressed && { backgroundColor: colors.press },
              ]}
            >
              <Text
                numberOfLines={2}
                style={[styles.label, large && styles.labelLarge, align, { color: colors.ink }]}
              >
                {item.label}
              </Text>
              {large ? null : bar(item.value)}
              <Text style={[styles.amount, { color: colors.ink, textAlign: textAlignment(!rtl) }]}>
                {amount(item.value)}
              </Text>
              {large ? bar(item.value) : null}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: 6 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600', writingDirection: 'auto' },
  value: {
    fontSize: 15,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
    writingDirection: 'auto',
  },
  slice: { flex: 1 },
  row: { alignItems: 'center', gap: 12, minHeight: 44 },
  rowLarge: { flexWrap: 'wrap', rowGap: 6, paddingVertical: 8 },
  labelLarge: { width: 'auto', flexGrow: 1, flexShrink: 1, flexBasis: '45%' },
  trackLarge: { flexGrow: 0, flexBasis: '100%' },
  label: { width: 88, fontSize: 13, lineHeight: 17, writingDirection: 'auto' },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5, opacity: 0.85 },
  amount: { minWidth: 64, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
