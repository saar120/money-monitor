import {
  Canvas,
  Group,
  Image,
  ImageShader,
  LinearGradient,
  Rect,
  Vertices,
  vec,
  type SkImage,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { pageCurl } from '../../src/shared/subscription-calendar.ts';

const STRIPS = 24;
const PERSPECTIVE = 1100;
const SIDE = 40;
const SHADOW = 48;

type Point = { x: number; y: number };

function tint(color: readonly [number, number, number], level: number) {
  'worklet';
  const [red, green, blue] = color.map((channel) => Math.round(channel * level));
  return `rgb(${red}, ${green}, ${blue})`;
}

function quad(
  points: Point[],
  topLeft: Point,
  topRight: Point,
  bottomLeft: Point,
  bottomRight: Point,
) {
  'worklet';
  points.push(topLeft, topRight, bottomLeft, topRight, bottomRight, bottomLeft);
}

/**
 * Draws the turning page over the calendar. React Native cannot nest 3D transforms, so the curl is
 * projected here and drawn as a mesh textured with a snapshot of the page.
 */
export function PageTurn({
  turning,
  resting,
  progress,
  width,
  height,
  paper,
}: {
  turning: SkImage | null;
  /** The month still on the pad while an earlier page comes back. */
  resting: SkImage | null;
  progress: SharedValue<number>;
  width: number;
  height: number;
  /** Back of the page as RGB levels, 0–255. */
  paper: readonly [number, number, number];
}) {
  const above = height * 0.95;
  const textures = useMemo(() => {
    const points: Point[] = [];
    for (let index = 0; index < STRIPS; index++) {
      const top = (index / STRIPS) * height;
      const bottom = ((index + 1) / STRIPS) * height;
      quad(points, vec(0, top), vec(width, top), vec(0, bottom), vec(width, bottom));
    }
    return points;
  }, [height, width]);

  const mesh = useDerivedValue(() => {
    const curl = pageCurl(progress.value, STRIPS, height);
    const step = height / STRIPS;
    const front: Point[] = [];
    const back: Point[] = [];
    const frontColors: string[] = [];
    const backColors: string[] = [];
    let low = 0;
    const project = (x: number, y: number, z: number) => {
      const scale = PERSPECTIVE / (PERSPECTIVE - z);
      const eye = height * 0.3;
      return { x: width / 2 + (x - width / 2) * scale, y: eye + (y - eye) * scale };
    };
    const hidden = { x: 0, y: 0 };
    curl.forEach(({ y, z, angle }, index) => {
      const endY = y + Math.cos(angle) * step;
      const endZ = z + Math.sin(angle) * step;
      const topLeft = project(0, y, z);
      const topRight = project(width, y, z);
      const bottomLeft = project(0, endY, endZ);
      const bottomRight = project(width, endY, endZ);
      const facing = bottomLeft.y >= topLeft.y && angle < Math.PI;
      if (facing) {
        quad(front, topLeft, topRight, bottomLeft, bottomRight);
        quad(back, hidden, hidden, hidden, hidden);
      } else {
        quad(front, hidden, hidden, hidden, hidden);
        quad(back, topLeft, topRight, bottomLeft, bottomRight);
      }
      const edge = Math.abs(Math.sin(angle));
      const nextEdge = Math.abs(Math.sin(curl[index + 1]?.angle ?? angle));
      const shadeFront = [
        tint([255, 255, 255], 1 - edge * 0.16),
        tint([255, 255, 255], 1 - nextEdge * 0.16),
      ];
      const shadeBack = [tint(paper, 0.97 - edge * 0.2), tint(paper, 0.97 - nextEdge * 0.2)];
      // Same corner order as quad().
      for (const corner of [0, 0, 1, 0, 1, 1]) {
        frontColors.push(shadeFront[corner]!);
        backColors.push(shadeBack[corner]!);
      }
      low = Math.max(low, y, endY);
    });
    return { front, back, frontColors, backColors, low, behind: (curl[0]?.angle ?? 0) > Math.PI };
  });

  const front = useDerivedValue(() => mesh.value.front);
  const back = useDerivedValue(() => mesh.value.back);
  const frontColors = useDerivedValue(() => mesh.value.frontColors);
  const backColors = useDerivedValue(() => mesh.value.backColors);
  // Once the binding has folded over, the rest of the page is behind the pad.
  const clip = useDerivedValue(() => ({
    x: -SIDE,
    y: -above,
    width: width + SIDE * 2,
    height: above + (mesh.value.behind ? 0 : height + SIDE),
  }));
  const tilt = useDerivedValue(() => [
    { rotate: -0.038 * Math.sin(Math.PI * Math.min(1, progress.value * 1.15)) },
  ]);
  const shadowMove = useDerivedValue(() => [{ translateY: mesh.value.low }]);
  const shadowOpacity = useDerivedValue(
    () => Math.min(1, progress.value * 5) * Math.min(1, mesh.value.low / 60),
  );

  return (
    <Canvas
      pointerEvents="none"
      style={[
        styles.canvas,
        { top: -above, left: -SIDE, width: width + SIDE * 2, height: above + height + SIDE },
      ]}
    >
      <Group transform={[{ translateX: SIDE }, { translateY: above }]}>
        {resting ? (
          <Image image={resting} x={0} y={0} width={width} height={height} fit="fill" />
        ) : null}
        {turning ? (
          <>
            <Group clip={{ x: 0, y: 0, width, height }}>
              <Group transform={shadowMove} opacity={shadowOpacity}>
                <Rect x={6} y={0} width={width - 12} height={SHADOW}>
                  <LinearGradient
                    start={vec(0, 0)}
                    end={vec(0, SHADOW)}
                    colors={['rgba(0, 0, 0, 0.16)', 'rgba(0, 0, 0, 0)']}
                  />
                </Rect>
              </Group>
            </Group>
            <Group clip={clip}>
              <Group transform={tilt} origin={vec(width / 2, 0)}>
                <Group>
                  <ImageShader image={turning} fit="fill" rect={{ x: 0, y: 0, width, height }} />
                  <Vertices vertices={front} textures={textures} />
                </Group>
                {/* blendMode applies to the canvas too: modulate darkens the page, never its corners. */}
                <Group color="white">
                  <Vertices vertices={front} colors={frontColors} blendMode="modulate" />
                  <Vertices vertices={back} colors={backColors} />
                </Group>
              </Group>
            </Group>
          </>
        ) : null}
      </Group>
    </Canvas>
  );
}

const styles = StyleSheet.create({ canvas: { position: 'absolute' } });
