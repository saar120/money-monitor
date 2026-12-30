import { cn } from '@/lib/cn';
import { barFill, barRest } from './bar-fill';
import { categorySolid } from './chart-theme';

export interface ShareBarProps {
  /** Value for this row. May be negative when `min < 0` (diverging around zero). */
  value: number;
  /** Upper scale bound across sibling rows. */
  max: number;
  /** Lower scale bound; set `< 0` for signed diverging bars (e.g. Net worth drivers). */
  min?: number;
  /** Category or item colour; lightness is clamped to match marks. */
  color: string;
  /** Bar thickness in pixels. */
  height?: number;
  /** Show a quiet `bg-fill` track behind unidirectional bars (default true). */
  track?: boolean;
  /** Accessible name when the bar conveys standalone value; omit when adjacent text states it. */
  label?: string;
  ariaValueText?: string;
  className?: string;
}

/**
 * Horizontal proportion bar without ECharts.
 * Supports both simple `0..max` share bars and signed diverging bars around a zero hairline.
 */
export function ShareBar(props: ShareBarProps) {
  const {
    value,
    max,
    min = 0,
    color,
    height = 8,
    track = true,
    label,
    ariaValueText,
    className,
  } = props;

  const solid = categorySolid(color);
  const fillBackground = `linear-gradient(180deg, color-mix(in oklab, ${solid} 88%, white), ${solid} 70%)`;

  if (min < 0) {
    const upper = Math.max(max, 0);
    const span = upper - min || 1;
    const zeroFraction = -min / span;
    const clampedValue = Math.min(Math.max(value, min), upper);
    const barFraction = Math.abs(clampedValue) / span;
    const isNegative = clampedValue < 0;

    return (
      <div
        dir="ltr"
        role={label ? 'meter' : undefined}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={upper}
        aria-valuenow={label ? value : undefined}
        aria-valuetext={ariaValueText}
        aria-hidden={label ? undefined : true}
        className={cn('relative w-full', className)}
        style={{ height: `${height}px` }}
      >
        {/* Zero baseline hairline */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-2 -bottom-2 w-px bg-line"
          style={{ left: `${zeroFraction * 100}%` }}
        />
        {barFraction > 0 && (
          <div
            className="absolute top-0 h-full rounded-full transition-transform duration-(--duration-panel) ease-out motion-reduce:transition-none"
            style={{
              left: isNegative
                ? `${(zeroFraction - barFraction) * 100}%`
                : `${zeroFraction * 100}%`,
              width: `max(4px, ${barFraction * 100}%)`,
              background: fillBackground,
              transformOrigin: isNegative ? 'right center' : 'left center',
            }}
          />
        )}
      </div>
    );
  }

  const safeMax = max > 0 ? max : 1;
  const ratio = Math.min(Math.max(value / safeMax, 0), 1);

  return (
    <div
      role={label ? 'meter' : undefined}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={label ? value : undefined}
      aria-valuetext={ariaValueText}
      aria-hidden={label ? undefined : true}
      className={cn('relative w-full overflow-hidden rounded-full', track && 'bg-fill', className)}
      style={{ height: `${height}px` }}
    >
      {ratio > 0 && (
        <div
          className={cn(barFill, 'duration-(--duration-panel)')}
          style={{ ...barRest(ratio, height), background: fillBackground }}
        />
      )}
    </div>
  );
}
