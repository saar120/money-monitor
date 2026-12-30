import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useReducedMotion } from './chart-theme';

type EChartsRuntime = typeof import('./echarts-runtime');

let runtimePromise: Promise<EChartsRuntime> | null = null;

/** Loads the tree-shaken ECharts bundle once on demand. */
function loadECharts(): Promise<EChartsRuntime> {
  runtimePromise ??= import('./echarts-runtime');
  return runtimePromise;
}

/** Tracks which charts have played their once-per-window-life entrance animation. */
const drawnCharts = new Set<string>();

export function hasChartDrawn(key: string | undefined): boolean {
  return key !== undefined && drawnCharts.has(key);
}

export function markChartDrawn(key: string | undefined): void {
  if (key !== undefined) drawnCharts.add(key);
}

export interface UseChartOptions {
  /** Stable key so the entrance draw plays only once per window life. */
  chartKey?: string;
  /** Option factory called only when `optionKey` changes. */
  option: EChartsCoreOption | null;
  /** Deterministic key for `option`: when unchanged, `setOption` is skipped. */
  optionKey: string;
  /** When true, bypasses update transitions (e.g. during live drag or keyboard step). */
  instant?: boolean;
  /** Set to true by a handler to show only the change it causes at once. */
  instantOnceRef?: React.RefObject<boolean>;
  /** Replace all series instead of merging by index. */
  notMerge?: boolean;
  /** Called after the chart renders or resizes so overlays can sync pixel positions. */
  onLayout?: (chart: ECharts) => void;
}

export interface UseChartResult {
  containerRef: React.RefObject<HTMLDivElement | null>;
  chartRef: React.RefObject<ECharts | null>;
  ready: boolean;
}

/**
 * Mounts a lazily-loaded ECharts instance with ResizeObserver, StrictMode-safe disposal,
 * draw-once tracking, and no-op skipping when data has not changed.
 */
export function useChart(params: UseChartOptions): UseChartResult {
  const {
    chartKey,
    option,
    optionKey,
    instant = false,
    instantOnceRef,
    notMerge = false,
    onLayout,
  } = params;
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  const hasPaintedRef = useRef(false);
  const [ready, setReady] = useState(false);

  const emitLayout = useEffectEvent((chart: ECharts) => {
    onLayout?.(chart);
  });

  // Mount ECharts once (lazily) and dispose cleanly on unmount / StrictMode double-invoke.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let instance: ECharts | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let drawTimer: number | null = null;

    void loadECharts().then(({ init }) => {
      if (cancelled || !container.isConnected) return;
      instance = init(container, undefined, { renderer: 'canvas' });
      chartRef.current = instance;
      lastKeyRef.current = null;
      hasPaintedRef.current = false;
      setReady(true);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver((entries) => {
          const rect = entries[0]?.contentRect;
          if (
            !instance ||
            instance.isDisposed() ||
            !hasPaintedRef.current ||
            !rect ||
            rect.width <= 0 ||
            rect.height <= 0
          ) {
            return;
          }
          instance.resize();
          emitLayout(instance);
        });
        resizeObserver.observe(container);
      }

      if (chartKey) {
        // Delay marking drawn past StrictMode's immediate unmount so first draw still animates.
        drawTimer = window.setTimeout(() => {
          if (!cancelled) drawnCharts.add(chartKey);
        }, 60);
      }
    });

    return () => {
      cancelled = true;
      if (drawTimer !== null) window.clearTimeout(drawTimer);
      resizeObserver?.disconnect();
      if (instance && !instance.isDisposed()) {
        instance.dispose();
      }
      chartRef.current = null;
      lastKeyRef.current = null;
      hasPaintedRef.current = false;
      setReady(false);
    };
  }, [chartKey]);

  // Apply option only when optionKey changes.
  useEffect(() => {
    const chart = chartRef.current;
    if (!ready || !chart || chart.isDisposed() || !option) return;
    if (lastKeyRef.current === optionKey) return;

    const alreadyDrawn = hasPaintedRef.current || hasChartDrawn(chartKey);
    const shouldAnimate = !reducedMotion && !instant && !instantOnceRef?.current;
    const optionWithMotion: EChartsCoreOption = {
      ...option,
      animation: shouldAnimate,
      // On first paint when already drawn in this window's life, skip entrance animation.
      animationDuration: !hasPaintedRef.current && alreadyDrawn ? 0 : option.animationDuration,
      animationDurationUpdate: shouldAnimate ? option.animationDurationUpdate : 0,
    };

    chart.setOption(
      optionWithMotion,
      notMerge
        ? { notMerge: true, lazyUpdate: false }
        : { replaceMerge: ['series'], lazyUpdate: false },
    );

    if (instantOnceRef) instantOnceRef.current = false;
    lastKeyRef.current = optionKey;
    hasPaintedRef.current = true;
    emitLayout(chart);
  }, [ready, option, optionKey, chartKey, instant, instantOnceRef, notMerge, reducedMotion]);

  return { containerRef, chartRef, ready };
}
