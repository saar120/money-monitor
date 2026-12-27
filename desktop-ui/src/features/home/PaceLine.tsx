import { useId } from 'react';
import { formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import type { MonthKind, PaceSeriesPoint } from './model';
import type { PaceGeometry } from './pace';
import { homeTexts } from './texts';

export interface PaceLineProps {
  width: number;
  height: number;
  geometry: PaceGeometry;
  monthKind: MonthKind;
  series: readonly PaceSeriesPoint[];
  scrubDay: number | null;
}

/**
 * Pure SVG Pace chart rendered behind Home's marks.
 * Always sits inside a `dir="ltr"` container so time runs left-to-right in both English and Hebrew.
 */
export function PaceLine({ width, height, geometry, monthKind, series, scrubDay }: PaceLineProps) {
  const gradientId = useId();
  const clipId = useId();
  const text = useText(homeTexts);

  const {
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    zeroY,
    linePath,
    areaPath,
    dottedPath,
    endPoint,
    xTicks,
  } = geometry;

  const scrubPoint =
    scrubDay !== null ? (series.find((point) => point.day === scrubDay) ?? null) : null;
  const scrubX = scrubPoint ? geometry.xForDay(scrubPoint.day) : null;
  const scrubY = scrubPoint ? geometry.yForValue(scrubPoint.value) : null;

  const endValueText = endPoint
    ? formatAmountParts(geometry.projected?.value ?? endPoint.value, 'ILS', {
        sign: 'auto',
        decimals: 0,
      }).text
    : '';
  const showTodayLabel =
    monthKind === 'current' && endPoint && endPoint.day > 0 && plotRight - endPoint.x > 108;
  return (
    <div dir="ltr" className="pointer-events-none absolute inset-0 select-none">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="absolute inset-0 overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--ink)" stopOpacity="0.10" />
            <stop offset="1" stopColor="var(--ink)" stopOpacity="0.01" />
          </linearGradient>
          <clipPath id={clipId}>
            <rect
              x={plotLeft - 4}
              y={plotTop - 16}
              width={plotRight - plotLeft + 8}
              height={plotBottom - plotTop + 28}
            />
          </clipPath>
        </defs>

        {/* Zero base line: stays visible even when cash dips below it */}
        <path
          d={`M${plotLeft},${zeroY.toFixed(1)} H${plotRight}`}
          stroke="var(--line)"
          strokeWidth={1}
        />

        {/* Soft area fill under active curve */}
        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

        {/* Forecast after today */}
        {dottedPath && (
          <path
            d={dottedPath}
            fill="none"
            stroke="var(--ink)"
            strokeOpacity={0.45}
            strokeWidth={2.5}
            strokeDasharray="0.1 7"
            strokeLinecap="round"
          />
        )}

        {/* Active pace curve */}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={3}
            strokeLinecap="round"
          />
        )}

        {/* Active endpoint dot */}
        {endPoint && series.length > 0 && (
          <circle
            cx={endPoint.x}
            cy={endPoint.y}
            r={6}
            fill="var(--ink)"
            stroke="var(--raised)"
            strokeWidth={3}
          />
        )}

        {/* Scrub hairline and active point (instant, zero easing) */}
        {scrubX !== null && scrubY !== null && (
          <>
            <line
              x1={scrubX}
              x2={scrubX}
              y1={plotTop - 8}
              y2={plotBottom}
              stroke="var(--line)"
              strokeWidth={1}
            />
            <circle
              cx={scrubX}
              cy={scrubY}
              r={5.5}
              fill="var(--ink)"
              stroke="var(--raised)"
              strokeWidth={2.5}
            />
          </>
        )}
      </svg>

      {/* Today label above today's endpoint */}
      {showTodayLabel && (
        <span
          className="absolute text-small font-semibold text-ink"
          style={{
            left: Math.max(plotLeft + 24, Math.min(plotRight - 24, endPoint.x)),
            top: Math.max(20, endPoint.y - 24),
            transform: 'translate(-50%, -50%)',
          }}
        >
          {text.today}
        </span>
      )}

      {/* End amount at right edge of dotted/solid line */}
      {endValueText && endPoint && (
        <span
          className="absolute text-body font-semibold tabular-nums text-ink"
          style={{
            left: plotRight,
            top: Math.max(
              20,
              Math.min(plotBottom - 16, (geometry.projected?.y ?? endPoint.y) - 34),
            ),
            transform: 'translate(-100%, -50%)',
          }}
        >
          {endValueText}
        </span>
      )}

      {/* X-axis day ticks: 1, 8, 15, 22, last */}
      {xTicks.map((tick) => (
        <span
          key={tick.day}
          className="absolute text-[11.5px] font-medium tabular-nums text-faint"
          style={{
            left: tick.x,
            top: height - 24,
            transform: 'translate(-50%, -50%)',
          }}
        >
          {tick.day}
        </span>
      ))}
    </div>
  );
}
