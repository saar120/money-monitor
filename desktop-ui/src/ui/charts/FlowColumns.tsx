import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { tone } from '@shared/design/tone';
import { categorySolid, useChartTheme, withAlpha } from './chart-theme';
import { ScrubOverlay, type ScrubPoint } from './ScrubOverlay';
import { useChart } from './useChart';

export interface FlowColumnItem {
  readonly label: string;
  /** Positive income amount drawn above the baseline. */
  readonly income: number;
  /** Positive spending amount drawn below the baseline. */
  readonly spending: number;
  readonly ariaValueText?: string;
}

export interface FlowColumnsProps {
  data: readonly FlowColumnItem[];
  /** Accessible name for the chart and its scrub slider. */
  label: string;
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  onScrub?: (index: number | null) => void;
  formatItemValueText?: (item: FlowColumnItem) => string;
  height?: number;
  barMaxWidth?: number;
  /** Stable key so the first-draw animation plays once per window life. */
  chartKey?: string;
  className?: string;
}

const GRID_TOP = 10;
const GRID_BOTTOM = 30;
const BAR_RADIUS = 8;

/**
 * Diverging cash-flow columns around a zero baseline:
 * income rises in `positive`, spending drops in `ink` at 80%; chosen month full, others 38%.
 */
export function FlowColumns(props: FlowColumnsProps) {
  const {
    data,
    label,
    selectedIndex = null,
    onSelect,
    onScrub,
    formatItemValueText,
    height = 240,
    barMaxWidth = 52,
    chartKey,
    className,
  } = props;

  const theme = useChartTheme();
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [instantAction, setInstantAction] = useState(false);
  const [layout, setLayout] = useState<{ xs: readonly number[]; zeroY: number | null }>({
    xs: [],
    zeroY: null,
  });

  const maxIncome = data.reduce((m, d) => Math.max(m, Math.max(0, d.income)), 0);
  const maxSpending = data.reduce((m, d) => Math.max(m, Math.max(0, d.spending)), 0);
  const maxAbs = Math.max(maxIncome, maxSpending, 1);

  const positiveTop = tone(theme.positive, theme.dark ? [0.76, 0.17] : [0.73, 0.17]);
  const positiveBottom = tone(theme.positive, theme.dark ? [0.64, 0.16] : [0.62, 0.16]);
  const positiveMutedBase = categorySolid(theme.positive);
  const chosenIncomeGradient = {
    type: 'linear' as const,
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: positiveTop },
      { offset: 1, color: positiveBottom },
    ],
  };

  const mutedIncomeColor = withAlpha(positiveMutedBase, theme.dark ? 0.36 : 0.42);
  const chosenSpendingColor = withAlpha(theme.ink, 0.92);
  const mutedSpendingColor = withAlpha(theme.ink, 0.36);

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
            left: 8,
            right: 8,
            top: GRID_TOP,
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
              fontFamily: theme.fontText,
              fontSize: 11,
              margin: 14,
              hideOverlap: true,
            },
          },
          yAxis: {
            type: 'value',
            show: false,
            min: -(maxSpending > 0 ? maxSpending * 1.12 : maxAbs * 0.25),
            max: maxIncome > 0 ? maxIncome * 1.08 : maxAbs * 0.25,
          },
          series: [
            {
              id: 'flow-income',
              type: 'bar',
              stack: 'flow',
              barMaxWidth,
              silent: true,
              data: data.map((item, index) => {
                const chosen = selectedIndex === null || selectedIndex === index;
                return {
                  value: Math.max(0, item.income),
                  itemStyle: {
                    color: chosen ? chosenIncomeGradient : mutedIncomeColor,
                    borderRadius: [BAR_RADIUS, BAR_RADIUS, 2, 2],
                  },
                };
              }),
            },
            {
              id: 'flow-spending',
              type: 'bar',
              stack: 'flow',
              barMaxWidth,
              silent: true,
              data: data.map((item, index) => {
                const chosen = selectedIndex === null || selectedIndex === index;
                return {
                  value: -Math.max(0, item.spending),
                  itemStyle: {
                    color: chosen ? chosenSpendingColor : mutedSpendingColor,
                    borderRadius: [2, 2, BAR_RADIUS, BAR_RADIUS],
                  },
                };
              }),
            },
          ],
        }
      : null;

  const optionKey = JSON.stringify({
    dark: theme.dark,
    font: theme.fontText,
    selectedIndex,
    barMaxWidth,
    data: data.map((d) => [d.label, d.income, d.spending]),
  });

  function syncLayout(chart: ECharts) {
    if (data.length === 0) {
      setLayout({ xs: [], zeroY: null });
      return;
    }
    const xs = data.map((_, index) => {
      const coords = chart.convertToPixel({ seriesIndex: 0 }, [index, 0]) as
        [number, number] | undefined;
      return coords && Number.isFinite(coords[0]) ? coords[0] : 0;
    });
    const zeroCoords = chart.convertToPixel({ seriesIndex: 0 }, [0, 0]) as
      [number, number] | undefined;
    const zeroY = zeroCoords && Number.isFinite(zeroCoords[1]) ? zeroCoords[1] : null;
    setLayout({ xs, zeroY });
  }

  const { containerRef } = useChart({
    chartKey,
    option,
    optionKey,
    instant: instantAction,
    onLayout: syncLayout,
  });

  function handleScrubChange(next: number | null) {
    if (next === scrubIndex) return;
    setScrubIndex(next);
    onScrub?.(next);
  }

  function handleSelect(index: number, viaKeyboard: boolean) {
    setInstantAction(viaKeyboard);
    onSelect?.(index);
  }

  const scrubPoints: ScrubPoint[] = data.map((item, index) => ({
    x: layout.xs[index] ?? 0,
    valueText:
      item.ariaValueText ??
      (formatItemValueText
        ? formatItemValueText(item)
        : `${item.label}, +${item.income}, −${item.spending}`),
  }));

  return (
    <div
      dir="ltr"
      className={cn('relative w-full select-none', className)}
      style={{ height: `${height}px` }}
    >
      {/* Crisp baseline hairline at y = 0 */}
      {layout.zeroY !== null && (
        <div
          aria-hidden
          data-flow-baseline=""
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-line"
          style={{ transform: `translate3d(0, ${layout.zeroY}px, 0)` }}
        />
      )}
      <div ref={containerRef} className="size-full" />
      {data.length > 0 && layout.xs.length === data.length && (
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
