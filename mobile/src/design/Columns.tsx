import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/LocalizedText';
import { chartIndexAtPosition } from '@/motion-state';
import { useAppColors } from '@/theme';
import { duration, easing } from './tokens';

export type ColumnPart = { key: string; value: number; color: string };

export type Column = {
  /** The month, `2026-08`: its button is `<barTestID>-<key>`. */
  key: string;
  label: string;
  accessibilityLabel: string;
  /** Stacked up from the base line, the first at the foot. */
  parts: readonly ColumnPart[];
  /** Stacked down from the base line. */
  below?: readonly ColumnPart[];
};

/** Room under the columns for the month names. */
const LABELS = 26;
const total = (parts: readonly ColumnPart[]) =>
  parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);

/**
 * Columns by month, the chosen one in full colour. Tap one, or drag or hold and drag across them.
 * Time runs left to right in every language.
 */
export function Columns({
  columns,
  height,
  selected,
  onSelect,
  top,
  testID,
  barTestID,
}: {
  columns: readonly Column[];
  /** The plot's height, without the month names. */
  height: number;
  selected: string;
  onSelect: (key: string) => void;
  /** The tallest column's amount, said once above the chart. */
  top: string;
  testID: string;
  barTestID: string;
}) {
  const colors = useAppColors();
  const up = Math.max(0, ...columns.map((column) => total(column.parts)));
  const down = Math.max(0, ...columns.map((column) => total(column.below ?? [])));
  const scale = height / Math.max(1, up + down);
  const baseline = up + down ? up * scale : height;
  const twoSided = columns.some((column) => column.below);
  const [settled, setSettled] = useState(false);
  useEffect(() => setSettled(true), []);

  const choose = (index: number) => {
    const key = columns[index]?.key;
    if (!key || key === selected) return;
    void Haptics.selectionAsync().catch(() => {});
    onSelect(key);
  };
  const width = useSharedValue(1);
  const last = useSharedValue(-1);
  const count = columns.length;
  const scrub = () =>
    Gesture.Pan()
      .onStart((event) => {
        last.set(chartIndexAtPosition(event.x, width.get(), count));
        runOnJS(choose)(last.get());
      })
      .onUpdate((event) => {
        const index = chartIndexAtPosition(event.x, width.get(), count);
        if (index === last.get()) return;
        last.set(index);
        runOnJS(choose)(index);
      });
  const gesture = Gesture.Race(
    scrub().activeOffsetX([-8, 8]).failOffsetY([-10, 10]),
    scrub().activateAfterLongPress(220),
  );

  return (
    <View>
      <Text allowFontScaling={false} style={[styles.top, { color: colors.faint }]}>
        {top}
      </Text>
      <GestureDetector gesture={gesture}>
        <View
          collapsable={false}
          onLayout={(event) => width.set(event.nativeEvent.layout.width)}
          style={[styles.plot, { height: height + LABELS }]}
          testID={testID}
        >
          {columns.map((column, index) => {
            const chosen = column.key === selected;
            return (
              <Pressable
                accessibilityLabel={column.accessibilityLabel}
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
                // By place from the end, so another range or window moves from the old heights.
                key={columns.length - index}
                onPress={() => choose(index)}
                style={styles.column}
                testID={`${barTestID}-${column.key}`}
              >
                <View style={[styles.track, { height: baseline }]}>
                  <Stack chosen={chosen} fromZero={settled} parts={column.parts} scale={scale} />
                </View>
                {column.below ? (
                  <View style={{ height: height - baseline }}>
                    <Stack
                      below
                      chosen={chosen}
                      fromZero={settled}
                      parts={column.below}
                      scale={scale}
                    />
                  </View>
                ) : null}
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[
                    styles.label,
                    chosen
                      ? { color: colors.ink, fontWeight: '600' }
                      : { color: colors.faint, fontWeight: '400' },
                  ]}
                >
                  {column.label}
                </Text>
              </Pressable>
            );
          })}
          {twoSided ? (
            <View
              pointerEvents="none"
              style={[styles.baseline, { top: baseline, backgroundColor: colors.line }]}
            />
          ) : null}
        </View>
      </GestureDetector>
    </View>
  );
}

function Stack({
  parts,
  scale,
  chosen,
  below,
  fromZero,
}: {
  parts: readonly ColumnPart[];
  scale: number;
  chosen: boolean;
  below?: boolean;
  fromZero: boolean;
}) {
  const reduced = useReducedMotion();
  const sum = total(parts);
  // A tiny amount still shows.
  const height = sum > 0 ? Math.max(3, sum * scale) : 0;
  const previous = useRef(fromZero ? 0 : height);
  const grow = useSharedValue(fromZero && !reduced ? 0 : 1);
  useEffect(() => {
    const from = previous.current;
    previous.current = height;
    if (reduced || !height) return grow.set(1);
    if (from !== height) grow.set(from / height);
    grow.set(withTiming(1, { duration: duration.panel, easing: Easing.bezier(...easing.inOut) }));
  }, [grow, height, reduced]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleY: grow.get() }] }));
  return (
    <Animated.View
      style={[
        styles.stack,
        below ? styles.stackBelow : styles.stackAbove,
        { height, opacity: chosen ? 1 : 0.35 },
        animated,
      ]}
    >
      {parts.map(({ key, value, color }) =>
        value > 0 ? <View key={key} style={{ flexGrow: value, backgroundColor: color }} /> : null,
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  top: { fontSize: 13, lineHeight: 18, alignSelf: 'flex-start', marginBottom: 6 },
  plot: { flexDirection: 'row', direction: 'ltr' },
  column: { flex: 1, minWidth: 0, alignItems: 'center' },
  track: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' },
  stack: {
    width: 38,
    maxWidth: '64%',
    alignSelf: 'center',
    overflow: 'hidden',
    borderCurve: 'continuous',
  },
  stackAbove: {
    flexDirection: 'column-reverse',
    borderTopStartRadius: 6,
    borderTopEndRadius: 6,
    transformOrigin: 'bottom',
  },
  stackBelow: {
    borderBottomStartRadius: 6,
    borderBottomEndRadius: 6,
    transformOrigin: 'top',
  },
  label: {
    position: 'absolute',
    bottom: 0,
    fontSize: 13,
    lineHeight: 17,
    textAlign: 'center',
  },
  baseline: { position: 'absolute', start: 0, end: 0, height: StyleSheet.hairlineWidth },
});
