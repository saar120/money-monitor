import { cn } from '@/lib/cn';
import { categorySolid } from './chart-theme';
import { buildSparklinePath } from './geometry';

export interface SparklineProps {
  /** Honest numbers: `null` breaks the line; fewer than 2 finite values draws nothing. */
  values: readonly (number | null)[];
  width?: number;
  height?: number;
  /** Stroke colour; defaults to `--ink`. */
  color?: string;
  strokeWidth?: number;
  /** Accessible name when the sparkline carries standalone meaning; omit if decorative. */
  label?: string;
  className?: string;
}

/** Tiny inline trend line, plain SVG without ECharts. */
export function Sparkline(props: SparklineProps) {
  const { values, width = 54, height = 18, color, strokeWidth = 1.75, label, className } = props;

  const path = buildSparklinePath(values, width, height, Math.max(2, strokeWidth));
  const stroke = color ? categorySolid(color) : 'var(--ink)';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('inline-block shrink-0 overflow-visible align-middle', className)}
    >
      {path && (
        <path
          d={path}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
