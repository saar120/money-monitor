import {
  Canvas,
  Circle,
  DashPathEffect,
  Line,
  LinearGradient,
  Path,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../LocalizedText';
import { useAppColors } from '../theme';
import type { PhonePaceGeometry } from './pace-geometry';

export interface PaceLineProps {
  width: number;
  height: number;
  geometry: PhonePaceGeometry;
  scrubDay?: number | null;
  scrubValue?: number | null;
}

function makePath(svg: string) {
  return svg ? Skia.Path.MakeFromSVGString(svg) : null;
}

/**
 * Pure Skia pace curve for Home's Pace view.
 * Always draws time left-to-right (even in Hebrew), matching Israeli banking charts and `1-foundation.md`.
 */
export function PaceLine({ width, height, geometry, scrubDay, scrubValue }: PaceLineProps) {
  const colors = useAppColors();

  const paths = useMemo(
    () => ({
      line: makePath(geometry.linePath),
      area: makePath(geometry.areaPath),
      dotted: makePath(geometry.dottedPath),
      prev: makePath(geometry.prevPath),
    }),
    [geometry.areaPath, geometry.dottedPath, geometry.linePath, geometry.prevPath],
  );

  const scrubPoint =
    scrubDay != null && scrubValue != null
      ? { x: geometry.xForDay(scrubDay), y: geometry.yForValue(scrubValue) }
      : null;

  const showZeroBaseline = geometry.zeroY < geometry.plotBottom - 1;

  return (
    <View style={[styles.stage, { width, height }]} pointerEvents="none">
      <Canvas style={{ width, height }}>
        {showZeroBaseline ? (
          <Line
            p1={vec(geometry.plotLeft, geometry.zeroY)}
            p2={vec(geometry.plotRight, geometry.zeroY)}
            color={colors.line}
            strokeWidth={1}
          />
        ) : null}

        {paths.area ? (
          <Path path={paths.area} style="fill" opacity={0.08}>
            <LinearGradient
              start={vec(0, geometry.plotTop)}
              end={vec(0, geometry.zeroY)}
              colors={[colors.ink, 'rgba(0,0,0,0)']}
            />
          </Path>
        ) : null}

        {paths.prev ? (
          <Path
            path={paths.prev}
            color={colors.ghost}
            opacity={0.55}
            style="stroke"
            strokeWidth={1.5}
            strokeCap="round"
          />
        ) : null}

        {paths.dotted ? (
          <Path
            path={paths.dotted}
            color={colors.ink}
            opacity={0.38}
            style="stroke"
            strokeWidth={3}
            strokeCap="round"
          >
            <DashPathEffect intervals={[0.1, 8]} />
          </Path>
        ) : null}

        {paths.line ? (
          <Path
            path={paths.line}
            color={colors.ink}
            style="stroke"
            strokeWidth={3.5}
            strokeCap="round"
            strokeJoin="round"
          />
        ) : null}

        {geometry.endPoint ? (
          <>
            <Circle
              cx={geometry.endPoint.x}
              cy={geometry.endPoint.y}
              r={7.5}
              color={colors.raised}
            />
            <Circle cx={geometry.endPoint.x} cy={geometry.endPoint.y} r={5.75} color={colors.ink} />
          </>
        ) : null}

        {scrubPoint ? (
          <>
            <Line
              p1={vec(scrubPoint.x, geometry.plotTop - 12)}
              p2={vec(scrubPoint.x, geometry.plotBottom)}
              color={colors.faint}
              opacity={0.45}
              strokeWidth={1}
            />
            <Circle cx={scrubPoint.x} cy={scrubPoint.y} r={9} color={colors.raised} />
            <Circle cx={scrubPoint.x} cy={scrubPoint.y} r={6} color={colors.ink} />
          </>
        ) : null}
      </Canvas>

      {/* Subtle area tint veil: Skia area above gets softened via dedicated low-opacity overlay */}
      {geometry.xTicks.map((tick) => (
        <Text
          key={tick.day}
          allowFontScaling={false}
          style={[
            styles.xTick,
            {
              color: colors.faint,
              left: tick.x - 16,
              top: height - 30,
            },
          ]}
        >
          {String(tick.day)}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    position: 'absolute',
    top: 0,
    left: 0,
    direction: 'ltr',
  },
  xTick: {
    position: 'absolute',
    width: 32,
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
