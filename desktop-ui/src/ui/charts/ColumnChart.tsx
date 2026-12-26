import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { categorySolid, categoryTile, useChartTheme, withAlpha } from './chart-theme';
import { ScrubOverlay, type ScrubPoint } from './ScrubOverlay';
import { useChart } from './useChart';

export interface ColumnItem {
  readonly label: string;
  readonly value: number;
  /** Optional formatted amount displayed above the bar when `showValues` is true. */
  readonly valueLabel?: string;
  readonly ariaValueText?: string;
}

export interface ColumnChartProps {
  data: readonly ColumnItem[];
  /** Accessible name for the chart and its scrub slider. */
  label: string;
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  onScrub?: (index: number | null) => void;
  /** Optional category colour: tile tone for unselected columns, clamped solid for chosen. */
  color?: string;
  /** Show compact totals above each column (default true). */
  showValues?: boolean;
  showAxisLabels?: boolean;
  formatValue?: (value: number, item: ColumnItem) => string;
  height?: number;
  barMaxWidth?: number;
  radius?: number;
  /** Stable key so the first-draw animation plays once per window life. */
  chartKey?: string;
  className?: string;
}

const GRID_TOP_WITH_VALUES = 26;
const GRID_TOP_PLAIN = 10;
const GRID_BOTTOM = 26;

export function ColumnChart(props: ColumnChartProps) {
  const {
    data,
    label,
    selectedIndex = null,
    onSelect,
    onScrub,
    color,
    showValues = true,
    formatValue,
    height = 160,
    barMaxWidth = 44,
    radius = 10,
    chartKey,
    className,
  } = props;

  const theme = useChartTheme();
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const instantOnceRef = useRef(false);
  const [xs, setXs] = useState<readonly number[]>([]);

  const gridTop = showValues ? GRID_TOP_WITH_VALUES : GRID_TOP_PLAIN;
  const activeSolid = color ? categorySolid(color) : theme.ink;
  const inactiveFill = color
    ? categoryTile(color, theme)
    : withAlpha(theme.ink, theme.dark ? 0.16 : 0.12);

  function labelForItem(item: ColumnItem): string {
    if (item.valueLabel !== undefined) return item.valueLabel;
    return formatValue ? formatValue(item.value, item) : String(item.value);
  }

  const option: EChartsCoreOption | null =
    data.length > 0
      ? {
          backgroundColor: 'transparent',
          animationDuration: 520,
          animationEasing: 'cubicOut',
          animationDurationUpdate: 220,
          animationEasingUpdate: 'cubicInOut',
          aria: { enabled: true, label: { description: label } },
          grid: {
            left: 4,
            right: 4,
            top: gridTop,
            bottom: GRID_BOTTOM,
            containLabel: false,
          },
          xAxis: {
            type: 'category',
            data: data.map((item, index) => ({
              value: item.label,
              textStyle: {
                color: selectedIndex === index ? theme.ink : theme.faint,
                fontWeight: selectedIndex === index ? 600 : 500,
              },
            })),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
              show: props.showAxisLabels ?? true,
              fontFamily: theme.fontText,
              fontSize: 11,
              margin: 10,
              hideOverlap: true,
            },
          },
          yAxis: {
            type: 'value',
            show: false,
          },
          series: [
            {
              id: 'columns',
              type: 'bar',
              barMaxWidth,
              silent: true,
              data: data.map((item, index) => {
                const chosen = selectedIndex === null || selectedIndex === index;
                return {
                  value: item.value,
                  itemStyle: {
                    color: chosen ? activeSolid : inactiveFill,
                    borderRadius: [radius, radius, Math.min(4, radius), Math.min(4, radius)],
                  },
                  label: showValues
                    ? {
                        show: true,
                        position: 'top',
                        distance: 6,
                        formatter: () => labelForItem(item),
                        color: chosen ? theme.ink : theme.faint,
                        fontFamily: theme.fontFigure,
                        fontSize: 11,
                        fontWeight: chosen ? 600 : 500,
                      }
                    : { show: false },
                };
              }),
            },
          ],
        }
      : null;

  const optionKey = JSON.stringify({
    dark: theme.dark,
    font: theme.fontText,
    activeSolid,
    inactiveFill,
    selectedIndex,
    showValues,
    barMaxWidth,
    radius,
    data: data.map((d) => [d.label, d.value, d.valueLabel]),
  });

  function syncLayout(chart: ECharts) {
    if (data.length === 0) {
      setXs([]);
      return;
    }
    const next = data.map((_, index) => {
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

  const scrubPoints: ScrubPoint[] = data.map((item, index) => ({
    x: xs[index] ?? 0,
    valueText: item.ariaValueText ?? `${item.label}, ${labelForItem(item)}`,
  }));

  return (
    <div
      dir="ltr"
      className={cn('relative w-full select-none', className)}
      style={{ height: `${height}px` }}
    >
      <div ref={containerRef} className="size-full" />
      {data.length > 0 && xs.length === data.length && (
        <ScrubOverlay
          points={scrubPoints}
          plotTop={gridTop}
          plotBottom={Math.max(gridTop, height - GRID_BOTTOM)}
          label={label}
          activeIndex={scrubIndex}
          onScrubChange={handleScrubChange}
          onSelect={onSelect ? handleSelect : undefined}
        />
      )}
    </div>
  );
}
