import { colors } from '@shared/design/tokens';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { barFill, barRest } from './bar-fill';
import { categorySolid, useChartTheme } from './chart-theme';
import { chartTexts } from './texts';

export interface BudgetBarProps {
  spent: number;
  limit: number;
  /** Category colour when spending is below the alert threshold. */
  color: string;
  /** Alert threshold ratio in `(0, 1]`; defaults to `0.8`. */
  alertAt?: number;
  /** Share of the current period elapsed (`0..1`), drawing a vertical tick for today. */
  todayRatio?: number | null;
  /** Track height in pixels; defaults to `8`. */
  height?: number;
  /** Accessible name for the progress bar. */
  label: string;
  ariaValueText?: string;
  className?: string;
}

/**
 * Budget progress bar without ECharts.
 * Slides its fill over 360ms ease-out and renders an optional tick mark for today.
 */
export function BudgetBar(props: BudgetBarProps) {
  const {
    spent,
    limit,
    color,
    alertAt = 0.8,
    todayRatio = null,
    height = 8,
    label,
    ariaValueText,
    className,
  } = props;

  const texts = useText(chartTexts);
  const theme = useChartTheme();
  const safeLimit = limit > 0 ? limit : 0;
  const rawRatio = safeLimit > 0 ? Math.max(0, spent / safeLimit) : spent > 0 ? 1 : 0;
  const clampedRatio = Math.min(rawRatio, 1);
  const isOver = safeLimit > 0 ? spent > safeLimit : spent > 0;
  const isWarning = !isOver && rawRatio >= alertAt;

  // The light theme's warning is made for text and turns brown as a bar, so both use the amber.
  const solid = categorySolid(isOver ? theme.critical : isWarning ? colors.dark.warning : color);
  const fillBackground = `linear-gradient(180deg, color-mix(in oklab, ${solid} 88%, white), ${solid} 70%)`;

  const overflowShare = isOver && safeLimit > 0 ? Math.min((spent - safeLimit) / spent, 0.5) : 0;
  const validToday =
    todayRatio !== null && Number.isFinite(todayRatio)
      ? Math.min(Math.max(todayRatio, 0), 1)
      : null;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeLimit}
      aria-valuenow={Math.max(0, spent)}
      aria-valuetext={ariaValueText}
      className={cn('relative w-full', className)}
      style={{ height: `${height}px` }}
    >
      {/* Track + fill */}
      <div className="relative size-full overflow-hidden rounded-full bg-fill">
        <div
          data-budget-fill=""
          className={cn(barFill, 'duration-[360ms]')}
          style={{ ...barRest(clampedRatio, height), background: fillBackground }}
        />
        {isOver && overflowShare > 0 && (
          <div
            aria-hidden
            data-budget-overflow=""
            className="pointer-events-none absolute inset-y-0 end-0 rounded-e-full"
            style={{
              width: `max(10px, ${overflowShare * 100}%)`,
              background:
                'repeating-linear-gradient(135deg, color-mix(in oklab, var(--canvas) 38%, transparent) 0 4px, transparent 4px 8px)',
            }}
          />
        )}
      </div>

      {/* Tick for today */}
      {validToday !== null && (
        <div
          aria-hidden
          data-budget-today=""
          title={texts.today}
          className="pointer-events-none absolute -top-1 -bottom-1 w-[1.5px] -translate-x-1/2 rounded-full bg-ink rtl:translate-x-1/2"
          style={{ insetInlineStart: `${validToday * 100}%` }}
        />
      )}
    </div>
  );
}
