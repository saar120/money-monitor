import { useId } from 'react';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import type { HeroMode, MonthKind, PaceSeriesPoint } from './model';
import type { PaceGeometry } from './pace';
import { homeTexts } from './texts';

export interface PaceLineProps {
  width: number;
  height: number;
  geometry: PaceGeometry;
  heroMode: HeroMode;
  monthKind: MonthKind;
  planned: number;
  prevMonth: string;
  series: readonly PaceSeriesPoint[];
  scrubDay: number | null;
}

/**
 * Pure SVG Pace chart rendered behind Home's marks.
 * Always sits inside a `dir="ltr"` container so time runs left-to-right in both English and Hebrew.
 */
export function PaceLine({
  width,
  height,
  geometry,
  heroMode,
  monthKind,
  planned,
  prevMonth,
  series,
  scrubDay,
}: PaceLineProps) {
  const gradientId = useId();
  const clipId = useId();
  const format = useFormat();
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
    prevPath,
    endPoint,
    prevEndPoint,
    startPoint,
    xTicks,
  } = geometry;

  const scrubPoint =
    scrubDay !== null ? (series.find((point) => point.day === scrubDay) ?? null) : null;
  const scrubX = scrubPoint ? geometry.xForDay(scrubPoint.day) : null;
  const scrubY = scrubPoint ? geometry.yForValue(scrubPoint.value) : null;

  const prevMonthLabel = format.monthParts(prevMonth).month;
  const endValueText = endPoint
    ? formatAmountParts(geometry.projected?.value ?? endPoint.value, 'ILS', {
        sign: 'auto',
        decimals: 0,
      }).text
    : '';
  const startBudgetText =
    heroMode === 'left' && planned > 0
      ? formatAmountParts(planned, 'ILS', { sign: 'never', decimals: 0 }).text
      : '';

  const showTodayLabel =
    monthKind === 'current' && endPoint && endPoint.day > 0 && plotRight - endPoint.x > 108;
  // Lift start budget label above the curve if a day-1 sticker sits near the start height.
  const day1Mark = geometry.marks.get(1);
  const startLabelAbove = Boolean(
    startPoint &&
    day1Mark &&
    day1Mark.role === 'sticker' &&
    Math.abs(day1Mark.y - startPoint.y) < 34,
  );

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

        {/* Zero base line: stays visible even when over budget dips below it */}
        <path
          d={`M${plotLeft},${zeroY.toFixed(1)} H${plotRight}`}
          stroke="var(--line)"
          strokeWidth={1}
        />

        {/* Soft area fill under active curve */}
        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

        {/* Previous month comparison ghost line */}
        {prevPath && (
          <path
            d={prevPath}
            clipPath={`url(#${clipId})`}
            fill="none"
            stroke="var(--ghost)"
            strokeWidth={1.5}
            strokeLinecap="round"
            opacity={0.75}
          />
        )}

        {/* Dotted flat continuation after today */}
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

      {/* Budget start label in Left mode */}
      {startBudgetText && startPoint && (
        <span
          className="absolute text-small font-medium tabular-nums text-muted"
          style={
            startLabelAbove
              ? {
                  left: plotLeft,
                  top: Math.max(20, startPoint.y - 26),
                  transform: 'translate(0, -50%)',
                }
              : {
                  left: plotLeft + 14,
                  top: startPoint.y - 1,
                  transform: 'translate(0, -50%)',
                }
          }
        >
          {startBudgetText}
        </span>
      )}

      {/* Previous month label at end of ghost line (drops below if end amount sits nearby) */}
      {prevEndPoint && prevPath && (
        <span
          className="absolute text-micro font-medium text-ghost"
          style={{
            left: Math.min(plotRight, prevEndPoint.x),
            top:
              endPoint && Math.abs(prevEndPoint.y - endPoint.y) < 36
                ? Math.min(plotBottom - 10, prevEndPoint.y + 14)
                : Math.max(plotTop - 10, Math.min(plotBottom - 12, prevEndPoint.y - 14)),
            transform: 'translate(-100%, -50%)',
          }}
        >
          {prevMonthLabel}
        </span>
      )}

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
