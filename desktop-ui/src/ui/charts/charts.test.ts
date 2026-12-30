import { describe, expect, it } from 'vitest';
import { categorySolid, withAlpha } from './chart-theme';
import { buildFlowGraph, escapeHtml } from './flow-layout';
import { buildSparklinePath, buildStepGeometry } from './geometry';
import { moveStretchHandle, nearestIndex, normalizeStretch, stepScrubIndex } from './scrub';

describe('chart-theme colour helpers', () => {
  it('clamps very dark and very pale colours to mark lightness bounds', () => {
    const lifted = categorySolid('#120824');
    const darkened = categorySolid('#f4f9ff');
    expect(lifted).toMatch(/^#[0-9a-f]{6}$/);
    expect(darkened).toMatch(/^#[0-9a-f]{6}$/);
    expect(lifted).not.toBe('#120824');
    expect(darkened).not.toBe('#f4f9ff');
  });

  it('keeps mid-range category palette colours intact', () => {
    expect(categorySolid('#4f7cff')).toBe('#4f7cff');
  });

  it('writes a stored colour with an alpha that ECharts can read', () => {
    expect(withAlpha('#0e0f12', 0.38)).toBe('rgba(14, 15, 18, 0.38)');
  });
});

describe('scrub and stretch logic', () => {
  it('picks the nearest point index along the x-axis', () => {
    expect(nearestIndex(0, [])).toBe(-1);
    expect(nearestIndex(-20, [10, 50, 90])).toBe(0);
    expect(nearestIndex(48, [10, 50, 90])).toBe(1);
    expect(nearestIndex(200, [10, 50, 90])).toBe(2);
  });

  it('steps keyboard scrub across arrows, Home, End, and Escape', () => {
    expect(stepScrubIndex(null, 'ArrowLeft', 6)).toBe(5);
    expect(stepScrubIndex(null, 'ArrowRight', 6)).toBe(0);
    expect(stepScrubIndex(2, 'ArrowLeft', 6)).toBe(1);
    expect(stepScrubIndex(0, 'ArrowLeft', 6)).toBe(0);
    expect(stepScrubIndex(5, 'ArrowRight', 6)).toBe(5);
    expect(stepScrubIndex(3, 'Home', 6)).toBe(0);
    expect(stepScrubIndex(1, 'End', 6)).toBe(5);
    expect(stepScrubIndex(3, 'Escape', 6)).toBeNull();
    expect(stepScrubIndex(3, 'Tab', 6)).toBeUndefined();
  });

  it('normalises drag stretches and enforces start < end on handle moves', () => {
    expect(normalizeStretch(5, 5, 12)).toBeNull();
    expect(normalizeStretch(9, 4, 12)).toEqual([4, 9]);
    expect(moveStretchHandle([4, 9], 'start', 11, 12)).toEqual([8, 9]);
    expect(moveStretchHandle([4, 9], 'end', 2, 12)).toEqual([4, 5]);
    expect(moveStretchHandle([4, 9], 'end', 20, 12)).toEqual([4, 11]);
  });
});

describe('StepLine and Sparkline geometry', () => {
  it('draws nothing for fewer than 2 records and stops at first/last within a wider domain', () => {
    expect(buildStepGeometry([{ at: 10, value: 100 }], 400, 120)).toBeNull();
    const geom = buildStepGeometry(
      [
        { at: 20, value: 100 },
        { at: 60, value: 200 },
      ],
      416,
      120,
      [0, 100],
    );
    expect(geom).not.toBeNull();
    // Plot width is 400 (pad 8 each side), so at=20 -> x=88 and at=60 -> x=248.
    expect(geom!.points[0]!.x).toBeCloseTo(88, 1);
    expect(geom!.points[1]!.x).toBeCloseTo(248, 1);
    expect(geom!.path).toContain('H248.0 V');
  });

  it('breaks sparkline paths on null gaps and centres flat lines', () => {
    expect(buildSparklinePath([10], 54, 18)).toBeNull();
    const gapped = buildSparklinePath([10, 20, null, 15, 25], 54, 18);
    expect(gapped).not.toBeNull();
    expect(gapped!.match(/M/g)?.length).toBe(2);

    const flat = buildSparklinePath([50, 50, 50], 54, 18);
    expect(flat).toContain(',9.0');
  });
});

describe('FlowDiagram layout', () => {
  it('compresses link widths with sqrt while conserving total width across the hub', () => {
    const graph = buildFlowGraph(
      [
        { id: 's1', label: 'Salary A', value: 18_500, color: '#22b573' },
        { id: 's2', label: 'Salary B', value: 16_200, color: '#14b8a6' },
      ],
      [
        { id: 'u1', label: 'Left over', value: 22_100, color: '#22b573' },
        { id: 'u2', label: 'Utilities', value: 100, color: '#f5b301' },
      ],
      'Cash flow',
      '#0e0f12',
      (c) => c,
    );
    expect(graph).not.toBeNull();
    const inLinks = graph!.links.filter((l) => l.target === 'hub');
    const outLinks = graph!.links.filter((l) => l.source === 'hub');
    const sumIn = inLinks.reduce((s, l) => s + l.value, 0);
    const sumOut = outLinks.reduce((s, l) => s + l.value, 0);
    expect(sumIn).toBeCloseTo(sumOut, 6);
    // Outgoing widths equal sqrt(realValue) while preserving exact realValue for tooltips.
    expect(outLinks[1]!.value).toBeCloseTo(10, 6);
    expect(outLinks[1]!.realValue).toBe(100);
  });

  it('ignores non-positive branches and escapes tooltip HTML', () => {
    expect(
      buildFlowGraph(
        [{ id: 's', label: 'A', value: 0, color: '#22b573' }],
        [],
        'Hub',
        '#000',
        (c) => c,
      ),
    ).toBeNull();
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
    );
  });
});
