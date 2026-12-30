import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPhonePaceGeometry } from './pace-geometry.ts';

test('buildPhonePaceGeometry places largest spent stickers with >= 36pt clearance and hides the rest', () => {
  const series = Array.from({ length: 18 }, (_, day) => ({
    day,
    value: Math.max(0, 15500 - day * 700),
  }));
  const marks = [
    { day: 1, kind: 'spent' as const, amount: 5400, paceValue: series[1]!.value },
    { day: 2, kind: 'spent' as const, amount: 120, paceValue: series[2]!.value },
    { day: 6, kind: 'spent' as const, amount: 2400, paceValue: series[6]!.value },
    { day: 15, kind: 'spent' as const, amount: 850, paceValue: series[15]!.value },
    { day: 21, kind: 'upcoming' as const, amount: 280, paceValue: series[17]!.value },
    { day: 28, kind: 'upcoming' as const, amount: 55, paceValue: series[17]!.value },
  ];

  const geom = buildPhonePaceGeometry({
    width: 386,
    height: 402,
    daysTotal: 31,
    heroMode: 'left',
    planned: 15500,
    series,
    prevSeries: [],
    marks,
  });

  assert.equal(geom.endPoint?.day, 17);
  assert.equal(geom.endPoint?.value, series[17]!.value);
  assert.ok(geom.linePath.startsWith('M'));
  assert.ok(geom.dottedPath.startsWith('M'));
  assert.equal(geom.marks.get(1)?.role, 'sticker');
  assert.equal(geom.marks.get(1)?.targetSize, 34);
  assert.equal(geom.marks.get(2)?.role, 'hidden');
  assert.equal(geom.marks.get(21)?.role, 'sticker');
  assert.equal(geom.marks.get(21)?.targetSize, 28);
  assert.deepEqual(
    geom.xTicks.map((t) => t.day),
    [1, 8, 15, 22, 31],
  );
});

test('buildPhonePaceGeometry dips below zero baseline when over budget', () => {
  const geom = buildPhonePaceGeometry({
    width: 386,
    height: 402,
    daysTotal: 30,
    heroMode: 'left',
    planned: 10000,
    series: [
      { day: 0, value: 10000 },
      { day: 10, value: -2000 },
    ],
    prevSeries: [],
    marks: [],
  });

  assert.ok(geom.endPoint!.y > geom.zeroY);
  assert.ok(geom.zeroY < geom.plotBottom);
});

test('payday stays visible beside a bill and at the posted endpoint', () => {
  for (const kind of ['spent', 'upcoming'] as const) {
    const geometry = buildPhonePaceGeometry({
      width: 360,
      height: 400,
      daysTotal: 30,
      heroMode: 'spent',
      planned: 0,
      series: [
        { day: 0, value: 0 },
        { day: kind === 'spent' ? 7 : 6, value: kind === 'spent' ? 1000 : 0 },
      ],
      forecast: [
        { day: 7, value: 1000 },
        { day: 8, value: 980 },
      ],
      prevSeries: [],
      marks: [
        { day: 8, kind: 'upcoming', amount: 20, paceValue: 980 },
        { day: 7, kind, salary: true, amount: -1000, paceValue: 1000 },
      ],
    });
    assert.equal(geometry.marks.get(7)?.role, 'sticker');
    if (kind === 'spent') assert.notEqual(geometry.marks.get(7)?.y, geometry.endPoint?.y);
  }
});
