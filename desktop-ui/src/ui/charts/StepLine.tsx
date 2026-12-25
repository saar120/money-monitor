import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useReducedMotion } from './chart-theme';
import { buildStepGeometry } from './geometry';
import { ScrubOverlay, type ScrubPoint } from './ScrubOverlay';
import { hasChartDrawn, markChartDrawn } from './useChart';

export interface StepRecord {
  /** Monotonic time coordinate (e.g. timestamp or day number). */
  readonly at: number;
  readonly value: number;
  readonly label: string;
  readonly ariaValueText?: string;
  /** Optional sticker node (e.g. a Mark) placed at this step. */
  readonly sticker?: ReactNode;
}

export interface StepLineProps {
  records: readonly StepRecord[];
  /** Accessible name for the chart and its scrub slider. */
  label: string;
  /** Optional `[start, end]` time window; nothing draws before the first or after the last record. */
  domain?: readonly [number, number];
  height?: number;
  /** Stable key so the first-draw animation plays once per window life. */
  chartKey?: string;
  onScrub?: (index: number | null) => void;
  formatValue?: (value: number, record: StepRecord) => string;
  className?: string;
}

const PAD_TOP = 18;
const PAD_BOTTOM = 16;

/**
 * Plain-SVG step line for bank balance history.
 * Draws only between recorded syncs, flat between them, with optional sticker nodes on steps.
 */
export function StepLine(props: StepLineProps) {
  const { records, label, domain, height = 120, chartKey, onScrub, formatValue, className } = props;
  const reducedMotion = useReducedMotion();
  const maskId = useId();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const maskRectRef = useRef<SVGRectElement | null>(null);
  const stickerRefs = useRef(new Map<number, HTMLDivElement>());
  const animatedRef = useRef(false);

  const [width, setWidth] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const next = el.clientWidth;
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geometry = buildStepGeometry(records, width, height, domain);
  const hasGeometry = geometry !== null;

  // First-draw reveal animation (once per window life; transform-only).
  useEffect(() => {
    if (!hasGeometry || animatedRef.current || reducedMotion || hasChartDrawn(chartKey)) return;

    const anims: Animation[] = [];
    const rect = maskRectRef.current;
    if (rect && typeof rect.animate === 'function') {
      anims.push(
        rect.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
          duration: 520,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }),
      );
    }

    let stickerOrder = 0;
    records.forEach((record, index) => {
      if (!record.sticker) return;
      const node = stickerRefs.current.get(index);
      if (node && typeof node.animate === 'function') {
        anims.push(
          node.animate(
            [
              { opacity: 0, transform: 'scale(0.55)' },
              { opacity: 1, transform: 'scale(1)' },
            ],
            {
              duration: 280,
              delay: 140 + stickerOrder * 40,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'backwards',
            },
          ),
        );
      }
      stickerOrder++;
    });

    // Not before StrictMode's second run, which starts it again.
    const timer = window.setTimeout(() => {
      animatedRef.current = true;
      markChartDrawn(chartKey);
    }, 60);
    return () => {
      // From here on it runs to its end, whatever changes around it.
      if (animatedRef.current) return;
      window.clearTimeout(timer);
      for (const anim of anims) anim.cancel();
    };
  }, [hasGeometry, chartKey, reducedMotion, records]);

  function handleScrubChange(next: number | null) {
    if (next === scrubIndex) return;
    setScrubIndex(next);
    onScrub?.(next);
  }

  const scrubPoints: ScrubPoint[] = geometry
    ? records.map((record, index) => {
        const pt = geometry.points[index]!;
        const formatted = formatValue ? formatValue(record.value, record) : String(record.value);
        return {
          x: pt.x,
          y: pt.y,
          valueText: record.ariaValueText ?? `${record.label}, ${formatted}`,
        };
      })
    : [];

  const lastPoint = geometry ? geometry.points[geometry.points.length - 1] : undefined;
  let stickerCount = 0;

  return (
    <div
      ref={boxRef}
      dir="ltr"
      className={cn('relative w-full select-none', className)}
      style={{ height: `${height}px` }}
    >
      {geometry && width > 0 && (
        <>
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            className="block overflow-visible"
            aria-hidden
          >
            <defs>
              <mask id={maskId}>
                <rect
                  ref={maskRectRef}
                  x={-16}
                  y={-16}
                  width={width + 32}
                  height={height + 32}
                  fill="white"
                  style={{ transformOrigin: '0px 0px' }}
                />
              </mask>
            </defs>
            <g mask={`url(#${maskId})`}>
              <path
                d={geometry.path}
                fill="none"
                stroke="var(--ink)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {lastPoint && (
                <circle
                  cx={lastPoint.x}
                  cy={lastPoint.y}
                  r={5}
                  fill="var(--ink)"
                  stroke="var(--canvas)"
                  strokeWidth={2.5}
                />
              )}
            </g>
          </svg>

          {/* Sticker nodes on chosen steps */}
          {records.map((record, index) => {
            if (!record.sticker) return null;
            const pt = geometry.points[index]!;
            const tilt = stickerCount % 2 === 0 ? -5 : 4;
            stickerCount++;
            const raised = scrubIndex === index;
            return (
              <div
                key={record.at}
                data-step-sticker={index}
                className="pointer-events-none absolute top-0 left-0"
                style={{
                  transform: `translate3d(${pt.x}px, ${pt.y}px, 0) translate(-50%, -50%)`,
                }}
              >
                <div
                  ref={(node) => {
                    if (node) stickerRefs.current.set(index, node);
                    else stickerRefs.current.delete(index);
                  }}
                  className="transition-transform duration-(--duration-enter) ease-out motion-reduce:transition-none"
                  style={{
                    transform: raised
                      ? 'translate3d(0, -3px, 0) rotate(0deg)'
                      : `rotate(${tilt}deg)`,
                  }}
                >
                  {record.sticker}
                </div>
              </div>
            );
          })}

          <ScrubOverlay
            points={scrubPoints}
            plotTop={PAD_TOP - 6}
            plotBottom={height - PAD_BOTTOM + 6}
            label={label}
            activeIndex={scrubIndex}
            onScrubChange={handleScrubChange}
            showDot
          />
        </>
      )}
    </div>
  );
}
