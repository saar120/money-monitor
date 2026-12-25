import { Link, linkOptions } from '@tanstack/react-router';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import type { OwnerKey } from '@/lib/owner';
import { monthPeriods } from '@/lib/month';
import { Amount } from '@/ui/Amount';
import { RollingAmount } from '@/ui/RollingAmount';
import type { HomeModelState } from './model';
import { homeTexts } from './texts';

export interface HomeHeroProps {
  state: HomeModelState;
  today: string;
  scope: OwnerKey | null;
  /** Active scrub day from the Pace chart, or `null` when resting. */
  scrubDay: number | null;
  /** Skip digit rolling (e.g. keyboard month turn or active scrub). */
  instantRoll: boolean;
  /** True when summary endpoint failed so unknown figures show `—` instead of 0. */
  summaryFailed?: boolean;
  /** True when budgets endpoint failed in Left mode. */
  budgetsFailed?: boolean;
}

export function HomeHero({
  state,
  today,
  scope,
  scrubDay,
  instantRoll,
  summaryFailed = false,
  budgetsFailed = false,
}: HomeHeroProps) {
  const format = useFormat();
  const text = useText(homeTexts);

  const range = monthPeriods(state.month, today).current;
  const monthName = format.monthParts(state.month).month;
  const prevMonthName = format.monthParts(state.prevMonth).month;
  const endDateLong = format.longDate(state.budgetsLeft.lastDate);

  const isScrubbing = scrubDay !== null;
  const scrubPoint = isScrubbing
    ? (state.paceSeries.find((pt) => pt.day === scrubDay) ?? null)
    : null;
  const scrubDate = isScrubbing ? `${state.month}-${String(scrubDay).padStart(2, '0')}` : null;

  // Determine hero label, value, tone, and link target.
  const isLeftMode = state.heroMode === 'left';
  const rawHeroValue = scrubPoint
    ? scrubPoint.value
    : isLeftMode
      ? state.budgetsLeft.left
      : state.spent;
  const isOver = isLeftMode && rawHeroValue < 0;
  const displayHeroValue = isOver ? Math.abs(rawHeroValue) : rawHeroValue;
  const heroMissing = isLeftMode ? budgetsFailed : summaryFailed;

  const heroLabel = scrubDate
    ? format.date(scrubDate)
    : isLeftMode
      ? isOver
        ? text.overBudgets
        : text.leftInBudgets
      : text.spentIn(monthName);

  const counted = {
    startDate: range.startDate,
    endDate: range.endDate,
    status: 'completed',
    inclusion: 'included',
    owner: scope ?? undefined,
  } as const;
  const spentTarget = linkOptions({
    to: '/transactions',
    search: { ...counted, direction: 'expense' },
  });
  const heroTarget = isLeftMode
    ? linkOptions({ to: '/budgets', search: { month: state.month } })
    : spentTarget;

  const perDayAmount =
    state.budgetsLeft.perDay !== null
      ? formatAmountParts(state.budgetsLeft.perDay, 'ILS', { sign: 'never', decimals: 0 }).text
      : null;

  const comparison = !summaryFailed && !isScrubbing ? state.comparison : null;
  const comparisonAmount = comparison
    ? formatAmountParts(comparison.delta, 'ILS', { sign: 'never', decimals: 0 }).text
    : '';

  const showLeftOver = !isLeftMode && state.monthKind === 'past';
  const showStillComing = isLeftMode || state.monthKind !== 'past';

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      {/* Primary Hero Figure */}
      <div className="min-w-0">
        <div className="text-body font-medium text-muted">{heroLabel}</div>
        <div className="-ms-[3px]">
          {heroMissing ? (
            <span
              data-home-hero-missing=""
              className="font-display text-figure-hero text-faint"
              aria-label={text.missingFigure}
            >
              {text.missingFigure}
            </span>
          ) : (
            <Link
              {...heroTarget}
              data-home-hero-link=""
              className="focus-ring inline-block rounded-control transition-opacity duration-120 hover:opacity-85"
            >
              <RollingAmount
                value={displayHeroValue}
                currency="ILS"
                size="hero"
                sign={isLeftMode ? 'never' : 'auto'}
                tone={isOver ? 'critical' : 'default'}
                instant={instantRoll || isScrubbing}
              />
            </Link>
          )}
        </div>

        {/* Subtitle under hero: per-day allowance in Left mode, or month comparison in Spent mode */}
        <div className="mt-1 min-h-5 text-body">
          {isLeftMode
            ? !isOver &&
              !budgetsFailed &&
              !isScrubbing &&
              perDayAmount && (
                <span>
                  <strong className="font-[550] text-ink">
                    <bdi dir="ltr" className="inline-block tabular-nums">
                      {perDayAmount}
                    </bdi>{' '}
                    {text.aDay}
                  </strong>{' '}
                  <span className="text-muted">{text.untilDate(endDateLong)}</span>
                </span>
              )
            : comparison && (
                <span className="text-muted">
                  {comparison.kind === 'same' ? (
                    text.sameAs(prevMonthName)
                  ) : (
                    <>
                      <span
                        className={cn(
                          'font-[550]',
                          comparison.kind === 'less' ? 'text-positive' : 'text-ink',
                        )}
                      >
                        <bdi dir="ltr" className="inline-block tabular-nums">
                          {comparisonAmount}
                        </bdi>{' '}
                        {comparison.kind === 'less' ? text.lessWord : text.moreWord}
                      </span>{' '}
                      <span>{text.thanMonth(prevMonthName)}</span>
                    </>
                  )}
                </span>
              )}
        </div>
      </div>

      {/* Side figures (up to 3), bottom-aligned; wrap below hero under 940px */}
      <div className="flex flex-wrap items-start gap-x-9 gap-y-3 pb-1">
        {/* Income, once the month has begun */}
        {state.monthKind !== 'future' && (
          <Link
            to="/transactions"
            search={{ ...counted, direction: 'income' }}
            data-home-figure="income"
            className="focus-ring group block rounded-small"
          >
            <div className="text-small font-medium text-muted transition-colors group-hover:text-ink">
              {text.income}
            </div>
            {summaryFailed ? (
              <span className="font-display text-figure-sm text-faint">{text.missingFigure}</span>
            ) : (
              <Amount value={state.income} currency="ILS" size="sm" sign="never" />
            )}
            <div className="h-4" />
          </Link>
        )}

        {/* Spent (only in Left mode, with its comparison line beneath it) */}
        {isLeftMode && state.monthKind !== 'future' && (
          <Link
            {...spentTarget}
            data-home-figure="spent"
            className="focus-ring group block rounded-small"
          >
            <div className="text-small font-medium text-muted transition-colors group-hover:text-ink">
              {text.spent}
            </div>
            {summaryFailed ? (
              <span className="font-display text-figure-sm text-faint">{text.missingFigure}</span>
            ) : (
              <Amount value={state.spent} currency="ILS" size="sm" sign="never" />
            )}
            <div className="h-4 text-small text-muted">
              {comparison &&
                (comparison.kind === 'same' ? (
                  <span>{text.sameAs(prevMonthName)}</span>
                ) : (
                  <span>
                    <span
                      className={cn(
                        'font-[550]',
                        comparison.kind === 'less' ? 'text-positive' : 'text-ink',
                      )}
                    >
                      <bdi dir="ltr" className="inline-block tabular-nums">
                        {comparisonAmount}
                      </bdi>{' '}
                      {comparison.kind === 'less' ? text.lessWord : text.moreWord}
                    </span>{' '}
                    <span>{text.thanMonth(prevMonthName)}</span>
                  </span>
                ))}
            </div>
          </Link>
        )}

        {/* Left over (income minus spending, in Spent mode for past months) */}
        {showLeftOver && (
          <Link
            {...(scope
              ? linkOptions({ to: '/transactions', search: counted })
              : linkOptions({ to: '/cash-flow', search: { month: state.month } }))}
            data-home-figure="cashFlow"
            className="focus-ring group block rounded-small"
          >
            <div className="text-small font-medium text-muted transition-colors group-hover:text-ink">
              {text.leftOver}
            </div>
            {summaryFailed ? (
              <span className="font-display text-figure-sm text-faint">{text.missingFigure}</span>
            ) : (
              <Amount
                value={state.leftOver}
                currency="ILS"
                size="sm"
                sign="auto"
                tone={state.leftOver > 0 ? 'positive' : 'default'}
              />
            )}
            <div className="h-4" />
          </Link>
        )}

        {/* Still coming (expected ILS subscription charges after today in this month) */}
        {showStillComing && (
          <Link
            to="/recurring-payments"
            search={{ month: state.month }}
            data-home-figure="stillComing"
            className="focus-ring group block rounded-small"
          >
            <div className="text-small font-medium text-muted transition-colors group-hover:text-ink">
              {text.stillComing}
            </div>
            <Amount value={state.stillComing} currency="ILS" size="sm" sign="never" />
            <div className="h-4" />
          </Link>
        )}
      </div>
    </div>
  );
}
