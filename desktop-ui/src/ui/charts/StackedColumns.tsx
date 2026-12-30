import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { categorySolid, useChartTheme, withAlpha } from './chart-theme';
import { ScrubOverlay, type ScrubPoint } from './ScrubOverlay';
import { useChart } from './useChart';

function resolveSurfaceColor(element: HTMLElement | null, fallback: string): string {
  let node: HTMLElement | null = element;
  while (node) {
    const bg = getComputedStyle(node).backgroundColor;
    if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg;
    node = node.parentElement;
  }
  return fallback;
}

export interface StackedSeries {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly values: readonly number[];
}

export interface StackedColumnsProps {
  /** Month or bucket labels along the horizontal axis. */
  labels: readonly string[];
  series: readonly StackedSeries[];
  /** Accessible name for the chart and its scrub slider. */
  label: string;
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  /** Category/series ID to spotlight; all other series dim across every column. */
  highlightedSeriesId?: string | null;
  onScrub?: (index: number | null) => void;
  formatColumnValueText?: (index: number, total: number, axisLabel: string) => string;
  height?: number;
  barMaxWidth?: number;
  /** Stable key so the first-draw animation plays once per window life. */
  chartKey?: string;
  className?: string;
}

const GRID_TOP = 10;
const GRID_BOTTOM = 28;
const OUTER_RADIUS = 8;
const SEGMENT_GAP = 1.5;

export function StackedColumns(props: StackedColumnsProps) {
  const {
    labels,
    series,
    label,
    selectedIndex = null,
    onSelect,
    highlightedSeriesId = null,
    onScrub,
    formatColumnValueText,
    height = 320,
    barMaxWidth = 56,
    chartKey,
    className,
  } = props;

  const theme = useChartTheme();
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const instantOnceRef = useRef(false);
  const [xs, setXs] = useState<readonly number[]>([]);
  const [surfaceColor, setSurfaceColor] = useState(theme.canvas);

  const colCount = labels.length;

  // Determine the lowest and highest non-zero segment per column so only outer corners round.
  const boundsPerColumn = labels.map((_, colIdx) => {
    let bottom = -1;
    let top = -1;
    for (let s = 0; s < series.length; s++) {
      const value = series[s]!.values[colIdx] ?? 0;
      if (value > 0) {
        if (bottom === -1) bottom = s;
        top = s;
      }
    }
    return { bottom, top };
  });

  const totals = labels.map((_, colIdx) =>
    series.reduce((sum, s) => sum + (s.values[colIdx] ?? 0), 0),
  );

  // The gap is cut out of a part itself. The thinnest parts would vanish, so theirs keeps their colour.
  const perPixel = Math.max(...totals, 0) / Math.max(1, height - GRID_TOP - GRID_BOTTOM);
  const isThin = (value: number) => value <= perPixel * SEGMENT_GAP * 4;

  const option: EChartsCoreOption | null =
    colCount > 0 && series.length > 0
      ? {
          backgroundColor: 'transparent',
          animationDuration: 520,
          animationEasing: 'cubicOut',
          animationDurationUpdate: 220,
          animationEasingUpdate: 'cubicInOut',
          aria: { enabled: true, label: { description: label } },
          grid: {
            left: 6,
            right: 6,
            top: GRID_TOP,
            bottom: GRID_BOTTOM,
            containLabel: false,
          },
          xAxis: {
            type: 'category',
            data: labels.map((text, index) => ({
              value: text,
              textStyle: {
                color: selectedIndex === index ? theme.ink : theme.faint,
                fontWeight: selectedIndex === index ? 600 : 500,
              },
            })),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
              fontFamily: theme.fontText,
              fontSize: 11,
              margin: 12,
              hideOverlap: true,
            },
          },
          yAxis: {
            type: 'value',
            show: false,
          },
          series: series.map((item, seriesIdx) => {
            const solid = categorySolid(item.color);
            const isHighlighted = highlightedSeriesId !== null && highlightedSeriesId === item.id;
            const isDimmedBySeries =
              highlightedSeriesId !== null && highlightedSeriesId !== item.id;

            return {
              id: `stack-${item.id}`,
              name: item.label,
              type: 'bar',
              stack: 'total',
              barMaxWidth,
              silent: true,
              data: labels.map((_, colIdx) => {
                const value = item.values[colIdx] ?? 0;
                const bounds = boundsPerColumn[colIdx]!;
                const isChosenColumn = selectedIndex === null || selectedIndex === colIdx;

                let opacity = isChosenColumn ? 1 : 0.38;
                if (isHighlighted) {
                  opacity = isChosenColumn ? 1 : 0.68;
                } else if (isDimmedBySeries) {
                  opacity = isChosenColumn ? 0.16 : 0.1;
                }

                let borderRadius: number | [number, number, number, number] = 0;
                if (seriesIdx === bounds.bottom && seriesIdx === bounds.top) {
                  borderRadius = [OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS];
                } else if (seriesIdx === bounds.top) {
                  borderRadius = [OUTER_RADIUS, OUTER_RADIUS, 0, 0];
                } else if (seriesIdx === bounds.bottom) {
                  borderRadius = [0, 0, OUTER_RADIUS, OUTER_RADIUS];
                }

                return {
                  value,
                  itemStyle: {
                    color: withAlpha(solid, opacity),
                    borderColor: isThin(value) ? withAlpha(solid, opacity) : surfaceColor,
                    borderWidth: value > 0 ? SEGMENT_GAP : 0,
                    borderRadius,
                  },
                };
              }),
            };
          }),
        }
      : null;

  const optionKey = JSON.stringify({
    dark: theme.dark,
    font: theme.fontText,
    surfaceColor,
    selectedIndex,
    highlightedSeriesId,
    barMaxWidth,
    labels,
    series: series.map((s) => [s.id, s.color, s.values]),
  });

  function syncLayout(chart: ECharts) {
    const surface = resolveSurfaceColor(chart.getDom(), theme.canvas);
    if (surface !== surfaceColor) setSurfaceColor(surface);
    if (colCount === 0 || series.length === 0) {
      setXs([]);
      return;
    }
    const next = labels.map((_, index) => {
      const coords = chart.convertToPixel({ seriesIndex: 0 }, [index, 0]) as
        [number, number] | undefined;
      return coords && Number.isFinite(coords[0]) ? coords[0] : 0;
    });
    setXs(next);
  }

  const { containerRef } = useChart({
    chartKey,
    option,
    optionKey,
    instantOnceRef,
    onLayout: syncLayout,
  });

  function handleScrubChange(next: number | null) {
    if (next === scrubIndex) return;
    setScrubIndex(next);
    onScrub?.(next);
  }

  function handleSelect(index: number, instant: boolean) {
    instantOnceRef.current = instant;
    onSelect?.(index);
  }

  const scrubPoints: ScrubPoint[] = labels.map((text, index) => {
    const total = totals[index] ?? 0;
    return {
      x: xs[index] ?? 0,
      valueText: formatColumnValueText
        ? formatColumnValueText(index, total, text)
        : `${text}, ${total}`,
    };
  });

  return (
    <div
      dir="ltr"
      className={cn('relative w-full select-none', className)}
      style={{ height: `${height}px` }}
    >
      <div ref={containerRef} className="size-full" />
      {colCount > 0 && xs.length === colCount && (
        <ScrubOverlay
          points={scrubPoints}
          plotTop={GRID_TOP}
          plotBottom={Math.max(GRID_TOP, height - GRID_BOTTOM)}
          label={label}
          activeIndex={scrubIndex}
          onScrubChange={handleScrubChange}
          onSelect={onSelect ? handleSelect : undefined}
          dragSelect={Boolean(onSelect)}
        />
      )}
    </div>
  );
}
