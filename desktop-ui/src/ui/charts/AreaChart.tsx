import type { ECharts, EChartsCoreOption } from 'echarts/core';
import type { KeyboardEvent, PointerEvent } from 'react';
import { useRef, useState } from 'react';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { categorySolid, useChartTheme, withAlpha } from './chart-theme';
import { moveStretchHandle, nearestIndex, normalizeStretch, stepScrubIndex } from './scrub';
import { chartTexts } from './texts';
import { useChart } from './useChart';

export interface AreaPoint {
  readonly label: string;
  /** Honest numbers: `null` leaves a gap and is never drawn as zero. */
  readonly value: number | null;
  /** Optional shorter x-axis tick label. */
  readonly axisLabel?: string;
  /** Spoken value for screen readers when scrubbing or moving stretch handles. */
  readonly ariaValueText?: string;
}

export interface AreaChartProps {
  data: readonly AreaPoint[];
  /** Accessible name for the chart and its scrub slider. */
  label: string;
  height?: number;
  /** Stable key so the first-draw animation plays once per window life. */
  chartKey?: string;
  /** Line colour; defaults to `--ink`. */
  color?: string;
  /** Show subtle area gradient under the line when no stretch is active. */
  area?: boolean;
  /** Allow dragging across the line to choose a stretch `[from, to]`. */
  stretchable?: boolean;
  /** Controlled stretch range `[from, to]`. */
  stretch?: readonly [number, number] | null;
  onStretch?: (range: readonly [number, number] | null) => void;
  onScrub?: (index: number | null) => void;
  showAxisLabels?: boolean;
  formatValue?: (value: number, point: AreaPoint) => string;
  className?: string;
}

interface LayoutPoint {
  readonly x: number;
  readonly y: number | null;
}

const GRID_TOP = 16;
const GRID_BOTTOM = 28;
const GRID_SIDE = 10;
const DRAG_THRESHOLD_PX = 6;

function computeYBounds(values: readonly (number | null)[]): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v !== null && Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    return { min: min - pad, max: max + pad };
  }
  const span = max - min;
  return { min: min - span * 0.08, max: max + span * 0.08 };
}

function pointValueText(
  point: AreaPoint,
  formatValue?: (value: number, point: AreaPoint) => string,
): string {
  if (point.ariaValueText) return point.ariaValueText;
  if (point.value === null) return `${point.label}, —`;
  const formatted = formatValue ? formatValue(point.value, point) : String(point.value);
  return `${point.label}, ${formatted}`;
}

export function AreaChart(props: AreaChartProps) {
  const {
    data,
    label,
    height = 290,
    chartKey,
    color,
    area = true,
    stretchable = false,
    stretch: controlledStretch,
    onStretch,
    onScrub,
    formatValue,
    className,
  } = props;

  const theme = useChartTheme();
  const texts = useText(chartTexts);
  const [internalStretch, setInternalStretch] = useState<readonly [number, number] | null>(null);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [layout, setLayout] = useState<readonly LayoutPoint[]>([]);
  const [dragging, setDragging] = useState(false);
  const [instantForData, setInstantForData] = useState<readonly AreaPoint[] | null>(null);

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<
    | { kind: 'none' }
    | { kind: 'pending'; startX: number; anchorIndex: number }
    | { kind: 'range'; anchorIndex: number }
    | { kind: 'handle'; end: 'start' | 'end' }
  >({ kind: 'none' });
  const pointerDownRef = useRef(false);

  const isControlledStretch = controlledStretch !== undefined;
  const activeStretch = isControlledStretch ? controlledStretch : internalStretch;

  // Clamp stretch to valid indices when data length changes.
  const validStretch: readonly [number, number] | null =
    activeStretch &&
    data.length >= 2 &&
    activeStretch[0] >= 0 &&
    activeStretch[1] < data.length &&
    activeStretch[0] < activeStretch[1]
      ? activeStretch
      : null;

  function setStretch(next: readonly [number, number] | null, instant = true) {
    setInstantForData(instant ? data : null);
    if (!isControlledStretch) setInternalStretch(next);
    onStretch?.(next);
  }

  function updateScrub(next: number | null) {
    if (next === scrubIndex) return;
    setScrubIndex(next);
    onScrub?.(next);
  }

  const values = data.map((d) => d.value);
  const bounds = computeYBounds(values);
  const nonNullCount = values.filter((v) => v !== null).length;
  const lineColor = color ? categorySolid(color) : theme.ink;
  const mutedLineColor = withAlpha(theme.ink, theme.dark ? 0.3 : 0.28);

  const option: EChartsCoreOption | null =
    nonNullCount >= 2 && bounds
      ? {
          backgroundColor: 'transparent',
          animationDuration: 520,
          animationEasing: 'cubicOut',
          animationDurationUpdate: 160,
          animationEasingUpdate: 'cubicInOut',
          aria: { enabled: true, label: { description: label } },
          grid: {
            left: GRID_SIDE,
            right: GRID_SIDE,
            top: GRID_TOP,
            bottom: GRID_BOTTOM,
            containLabel: false,
          },
          xAxis: {
            type: 'category',
            boundaryGap: false,
            data: data.map((d) => d.axisLabel ?? d.label),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
              show: props.showAxisLabels ?? true,
              color: theme.faint,
              fontFamily: theme.fontText,
              fontSize: 11,
              fontWeight: 500,
              margin: 12,
              interval: 0,
              hideOverlap: true,
            },
          },
          yAxis: {
            type: 'value',
            show: false,
            min: bounds.min,
            max: bounds.max,
          },
          visualMap: validStretch
            ? {
                type: 'piecewise',
                show: false,
                dimension: 0,
                seriesIndex: 0,
                pieces: [{ gte: validStretch[0], lte: validStretch[1], color: lineColor }],
                outOfRange: { color: mutedLineColor },
              }
            : undefined,
          series: [
            {
              id: 'area-main',
              type: 'line',
              smooth: 0.32,
              showSymbol: false,
              connectNulls: false,
              silent: true,
              data: values,
              lineStyle: {
                width: validStretch ? 3.25 : 2.75,
                ...(validStretch ? {} : { color: lineColor }),
                cap: 'round',
                join: 'round',
              },
              areaStyle:
                area && !validStretch
                  ? {
                      color: {
                        type: 'linear',
                        x: 0,
                        y: 0,
                        x2: 0,
                        y2: 1,
                        colorStops: [
                          { offset: 0, color: withAlpha(lineColor, theme.dark ? 0.14 : 0.08) },
                          { offset: 1, color: withAlpha(lineColor, 0) },
                        ],
                      },
                    }
                  : undefined,
            },
          ],
        }
      : null;

  const optionKey = JSON.stringify({
    dark: theme.dark,
    font: theme.fontText,
    lineColor,
    area,
    stretch: validStretch,
    data: data.map((d) => [d.axisLabel ?? d.label, d.value]),
  });

  function syncLayout(chart: ECharts) {
    if (data.length === 0 || !bounds) {
      setLayout([]);
      return;
    }
    const next: LayoutPoint[] = data.map((point, index) => {
      const yValue = point.value ?? bounds.min;
      const coords = chart.convertToPixel({ seriesIndex: 0 }, [index, yValue]) as
        [number, number] | undefined;
      if (!coords || !Number.isFinite(coords[0])) {
        return { x: 0, y: null };
      }
      return {
        x: coords[0],
        y: point.value !== null && Number.isFinite(coords[1]) ? coords[1] : null,
      };
    });
    setLayout(next);
  }

  const { containerRef } = useChart({
    chartKey,
    option,
    optionKey,
    instant: dragging || instantForData === data,
    notMerge: true,
    onLayout: syncLayout,
  });

  const xs = layout.map((p) => p.x);

  function indexFromClientX(clientX: number): number | null {
    const el = surfaceRef.current;
    if (!el || xs.length === 0) return null;
    const rect = el.getBoundingClientRect();
    const index = nearestIndex(clientX - rect.left, xs);
    return index >= 0 ? index : null;
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    pointerDownRef.current = true;
    const index = indexFromClientX(event.clientX);
    if (index === null) return;

    if (stretchable && data.length >= 2) {
      dragModeRef.current = { kind: 'pending', startX: event.clientX, anchorIndex: index };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (event.pointerType !== 'mouse') {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    updateScrub(index);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const index = indexFromClientX(event.clientX);
    if (index === null) return;
    const mode = dragModeRef.current;

    if (mode.kind === 'pending') {
      if (Math.abs(event.clientX - mode.startX) >= DRAG_THRESHOLD_PX) {
        dragModeRef.current = { kind: 'range', anchorIndex: mode.anchorIndex };
        setDragging(true);
        updateScrub(null);
        const range = normalizeStretch(mode.anchorIndex, index, data.length);
        if (range) setStretch(range, true);
      }
      return;
    }

    if (mode.kind === 'range') {
      const range = normalizeStretch(mode.anchorIndex, index, data.length);
      if (range) setStretch(range, true);
      return;
    }

    if (mode.kind === 'handle' && validStretch) {
      const moved = moveStretchHandle(validStretch, mode.end, index, data.length);
      if (moved[0] !== validStretch[0] || moved[1] !== validStretch[1]) {
        setStretch(moved, true);
      }
      return;
    }

    updateScrub(index);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const mode = dragModeRef.current;
    dragModeRef.current = { kind: 'none' };
    pointerDownRef.current = false;
    setDragging(false);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (mode.kind === 'pending' && validStretch) {
      // Plain click outside the stretch band clears the stretch.
      const rect = surfaceRef.current?.getBoundingClientRect();
      const fromPt = layout[validStretch[0]];
      const toPt = layout[validStretch[1]];
      if (rect && fromPt && toPt) {
        const localX = event.clientX - rect.left;
        if (localX < fromPt.x || localX > toPt.x) {
          setStretch(null, true);
        }
      }
    }

    if (event.pointerType !== 'mouse') {
      updateScrub(null);
    }
  }

  function handlePointerLeave(event: PointerEvent<HTMLDivElement>) {
    if (dragModeRef.current.kind !== 'none') return;
    if (event.pointerType === 'mouse') {
      updateScrub(null);
    }
  }

  function handleSliderKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      stretchable &&
      event.shiftKey &&
      data.length >= 2 &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      event.preventDefault();
      const delta = event.key === 'ArrowLeft' ? -1 : 1;
      if (validStretch) {
        setStretch(
          moveStretchHandle(validStretch, 'end', validStretch[1] + delta, data.length),
          true,
        );
      } else {
        const base = scrubIndex ?? data.length - 1;
        const range = normalizeStretch(base, base + delta, data.length);
        if (range) {
          updateScrub(null);
          setStretch(range, true);
        }
      }
      return;
    }

    const next = stepScrubIndex(scrubIndex, event.key, data.length);
    if (next === undefined) return;
    event.preventDefault();
    if (next === null) {
      if (scrubIndex !== null) {
        updateScrub(null);
      } else if (validStretch) {
        setStretch(null, true);
      }
      return;
    }
    updateScrub(next);
  }

  function startHandleDrag(end: 'start' | 'end', event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.stopPropagation();
    dragModeRef.current = { kind: 'handle', end };
    setDragging(true);
    updateScrub(null);
    surfaceRef.current?.setPointerCapture(event.pointerId);
  }

  function handleStretchKeyDown(end: 'start' | 'end', event: KeyboardEvent<HTMLDivElement>) {
    if (!validStretch) return;
    const step = event.shiftKey ? 3 : 1;
    const current = end === 'start' ? validStretch[0] : validStretch[1];
    let target: number;

    switch (event.key) {
      case 'ArrowLeft':
        target = current - step;
        break;
      case 'ArrowRight':
        target = current + step;
        break;
      case 'Home':
        target = end === 'start' ? 0 : validStretch[0] + 1;
        break;
      case 'End':
        target = end === 'start' ? validStretch[1] - 1 : data.length - 1;
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        setStretch(null, true);
        surfaceRef.current?.focus();
        return;
      default:
        return;
    }

    event.preventDefault();
    event.stopPropagation();
    setStretch(moveStretchHandle(validStretch, end, target, data.length), true);
  }

  const plotTop = GRID_TOP;
  const plotBottom = Math.max(plotTop, height - GRID_BOTTOM);
  const plotHeight = plotBottom - plotTop;

  const activePoint = scrubIndex !== null ? data[scrubIndex] : undefined;
  const activePos = scrubIndex !== null ? layout[scrubIndex] : undefined;

  const fromPos = validStretch ? layout[validStretch[0]] : undefined;
  const toPos = validStretch ? layout[validStretch[1]] : undefined;
  const fromData = validStretch ? data[validStretch[0]] : undefined;
  const toData = validStretch ? data[validStretch[1]] : undefined;
  const stretchPositive =
    fromData?.value != null && toData?.value != null && toData.value >= fromData.value;
  const bandWidth = fromPos && toPos ? Math.max(0, toPos.x - fromPos.x) : 0;

  return (
    <div
      dir="ltr"
      className={cn('relative w-full select-none', className)}
      style={{ height: `${height}px` }}
    >
      {/* Tinted stretch band behind the line */}
      {validStretch && fromPos && toPos && bandWidth > 0 && (
        <div
          aria-hidden
          data-stretch-band=""
          className="pointer-events-none absolute top-0 left-0 rounded-popup"
          style={{
            height: `${plotHeight + 12}px`,
            width: `${bandWidth}px`,
            transform: `translate3d(${fromPos.x}px, ${Math.max(0, plotTop - 8)}px, 0)`,
            background: stretchPositive
              ? withAlpha(theme.positive, theme.dark ? 0.14 : 0.11)
              : theme.fill,
          }}
        />
      )}

      {/* ECharts canvas container keeps final size while loading */}
      <div ref={containerRef} className="size-full" />

      {/* Interaction & scrub layer */}
      {nonNullCount >= 2 && (
        <div
          ref={surfaceRef}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, data.length - 1)}
          aria-valuenow={scrubIndex ?? data.length - 1}
          aria-valuetext={pointValueText(activePoint ?? data.at(-1)!, formatValue)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragModeRef.current = { kind: 'none' };
            pointerDownRef.current = false;
            setDragging(false);
            updateScrub(null);
          }}
          onPointerLeave={handlePointerLeave}
          onFocus={() => {
            if (!pointerDownRef.current && scrubIndex === null && data.length > 0) {
              updateScrub(data.length - 1);
            }
          }}
          onBlur={() => {
            if (dragModeRef.current.kind === 'none') updateScrub(null);
          }}
          onKeyDown={handleSliderKeyDown}
          className={cn(
            'absolute inset-0 touch-pan-y rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            stretchable && 'cursor-crosshair',
          )}
        >
          {/* Scrub hairline + dot (0ms, no easing) */}
          {!dragging && activePos && plotHeight > 0 && (
            <>
              <div
                aria-hidden
                data-scrub-hairline=""
                className="pointer-events-none absolute top-0 left-0 w-px bg-ink/20"
                style={{
                  height: `${plotHeight}px`,
                  transform: `translate3d(${activePos.x}px, ${plotTop}px, 0)`,
                }}
              />
              {activePos.y !== null && (
                <div
                  aria-hidden
                  data-scrub-dot=""
                  className="pointer-events-none absolute top-0 left-0 size-2.5 rounded-full border-2 border-canvas bg-ink"
                  style={{
                    transform: `translate3d(${activePos.x - 5}px, ${activePos.y - 5}px, 0)`,
                  }}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* Stretch endpoint handles (focusable sliders) */}
      {stretchable && validStretch && fromPos && toPos && fromData && toData && (
        <>
          {fromPos.y !== null && (
            <div
              role="slider"
              tabIndex={0}
              data-stretch-handle="start"
              aria-label={texts.stretchStart}
              aria-orientation="horizontal"
              aria-valuemin={0}
              aria-valuemax={validStretch[1] - 1}
              aria-valuenow={validStretch[0]}
              aria-valuetext={pointValueText(fromData, formatValue)}
              onPointerDown={(event) => startHandleDrag('start', event)}
              onKeyDown={(event) => handleStretchKeyDown('start', event)}
              className="group absolute top-0 left-0 flex size-8 cursor-ew-resize items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
              style={{
                transform: `translate3d(${fromPos.x - 16}px, ${fromPos.y - 16}px, 0)`,
              }}
            >
              <span className="size-3.5 rounded-full border-[3px] border-ink bg-canvas transition-transform duration-(--duration-press) ease-out group-hover:scale-110" />
            </div>
          )}
          {toPos.y !== null && (
            <div
              role="slider"
              tabIndex={0}
              data-stretch-handle="end"
              aria-label={texts.stretchEnd}
              aria-orientation="horizontal"
              aria-valuemin={validStretch[0] + 1}
              aria-valuemax={data.length - 1}
              aria-valuenow={validStretch[1]}
              aria-valuetext={pointValueText(toData, formatValue)}
              onPointerDown={(event) => startHandleDrag('end', event)}
              onKeyDown={(event) => handleStretchKeyDown('end', event)}
              className="group absolute top-0 left-0 flex size-8 cursor-ew-resize items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
              style={{
                transform: `translate3d(${toPos.x - 16}px, ${toPos.y - 16}px, 0)`,
              }}
            >
              <span className="size-3.5 rounded-full border-[3px] border-ink bg-canvas transition-transform duration-(--duration-press) ease-out group-hover:scale-110" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
