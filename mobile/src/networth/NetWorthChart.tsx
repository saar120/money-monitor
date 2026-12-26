import { Canvas, Circle, Line, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  runOnJS,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useAppColors } from '@/theme';
import { indexAt, linePoints } from './model.ts';

const HEIGHT = 240;

/**
 * The net worth line from edge to edge. Hold and drag to pick a point; `selected` stays after the
 * finger lifts. Time runs left to right in Hebrew too: Skia does not mirror.
 */
export function NetWorthChart({
  totals,
  selected,
  onSelect,
}: {
  totals: readonly number[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const colors = useAppColors();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const points = useMemo(() => linePoints(totals, width, HEIGHT), [totals, width]);
  const [line, area] = useMemo(() => {
    const path = `M ${points.map((point) => `${point.x} ${point.y}`).join(' L ')}`;
    const closed = `${path} L ${points.at(-1)!.x} ${HEIGHT} L ${points[0]!.x} ${HEIGHT} Z`;
    return [Skia.Path.MakeFromSVGString(path)!, Skia.Path.MakeFromSVGString(closed)!];
  }, [points]);

  const drawn = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    drawn.set(reduced ? 1 : withTiming(1, { duration: 520 }));
  }, [drawn, reduced]);

  const shown = selected ?? points.length - 1;
  const picked = useSharedValue(shown);
  const held = useSharedValue(0);
  useEffect(() => {
    picked.set(shown);
  }, [picked, shown]);

  const last = useRef(selected);
  useEffect(() => {
    last.current = selected;
  }, [selected]);
  const choose = (index: number) => {
    if (index === last.current) return;
    last.current = index;
    void Haptics.selectionAsync();
    onSelect(index);
  };

  const scrub = (x: number) => {
    'worklet';
    const index = indexAt(x, points);
    picked.set(index);
    runOnJS(choose)(index);
  };
  const pan = Gesture.Pan()
    .activateAfterLongPress(120)
    .onStart((event) => {
      held.set(1);
      scrub(event.x);
    })
    .onUpdate((event) => scrub(event.x))
    .onFinalize(() => held.set(0));

  const dot = useDerivedValue(() => points[Math.min(picked.get(), points.length - 1)]!);
  const x = useDerivedValue(() => dot.get().x);
  const y = useDerivedValue(() => dot.get().y);
  const top = useDerivedValue(() => vec(dot.get().x, 0));
  const bottom = useDerivedValue(() => vec(dot.get().x, HEIGHT));

  return (
    <GestureDetector gesture={pan}>
      <View collapsable={false} style={{ height: HEIGHT }}>
        <Canvas style={{ width, height: HEIGHT }}>
          <Path path={area} opacity={drawn}>
            <LinearGradient
              start={vec(0, 0)}
              end={vec(0, HEIGHT)}
              colors={[`${colors.ink}1f`, `${colors.ink}00`]}
            />
          </Path>
          <Line p1={top} p2={bottom} color={colors.faint} strokeWidth={1} opacity={held} />
          <Path
            path={line}
            color={colors.ink}
            style="stroke"
            strokeWidth={3.5}
            strokeCap="round"
            strokeJoin="round"
            end={drawn}
          />
          <Circle cx={x} cy={y} r={8} color={colors.canvas} opacity={drawn} />
          <Circle cx={x} cy={y} r={5} color={colors.ink} opacity={drawn} />
        </Canvas>
      </View>
    </GestureDetector>
  );
}
