import { Link, linkOptions } from '@tanstack/react-router';
import { MonthComparison } from '@/domain/MonthComparison';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import type { OwnerKey } from '@/lib/owner';
import { monthPeriods, shiftMonth, monthRange } from '@/lib/month';
import { Amount } from '@/ui/Amount';
import { RollingAmount } from '@/ui/RollingAmount';
import type { HomeModelState } from './model';
import { homeTexts } from './texts';

export interface HomeHeroProps {
  rewinding: boolean;
  state: HomeModelState;
  today: string;
  scope: OwnerKey | null;
  /** Active scrub day from the Pace chart, or `null` when resting. */
  scrubDay: number | null;
  /** Skip digit rolling (e.g. keyboard month turn or active scrub). */
  instantRoll: boolean;
  /** True when summary endpoint failed so unknown figures show `—` instead of 0. */
  summaryFailed?: boolean;
}

export function HomeHero({
  rewinding,
  state,
  today,
  scope,
  scrubDay,
  instantRoll,
  summaryFailed = false,
}: HomeHeroProps) {
  const format = useFormat();
  const text = useText(homeTexts);

  const range = monthPeriods(state.month, today).current;
  const f = state.finance;
  const isScrubbing = scrubDay !== null;
  const historical = rewinding || isScrubbing;
  const point = f?.daily[scrubDay ?? state.day];
  const value = historical ? point?.value : f?.free;
  const heroLabel = historical
    ? format.date(state.month + '-' + String(scrubDay ?? state.day).padStart(2, '0'))
    : f?.upcoming.length
      ? text.estimated
      : text.free;
  const year = state.month.slice(0, 4);
  const comparison = state.comparison;
  const counted = {
    startDate: range.startDate,
    endDate: historical
      ? state.month + '-' + String(scrubDay ?? state.day).padStart(2, '0')
      : range.endDate,
    status: 'completed',
    inclusion: 'included',
    owner: scope ?? undefined,
  } as const;
  const spentTarget = linkOptions({
    to: '/transactions',
    search: { ...counted, direction: 'expense' },
  });
  const heroTarget = linkOptions({
    to: '/transactions',
    search: { ...counted, status: undefined },
  });

  const showLeftOver = state.monthKind === 'past';
  const showStillComing = !showLeftOver;
  const figures = [
    {
      key: 'saved',
      label: text.saved,
      value: historical ? point?.saved : f?.saved,
      search: { ...counted, category: 'savings' },
    },
    {
      key: 'yearSaved',
      label: text.yearSaved + ' ' + year,
      value: historical ? point?.yearSaved : f?.yearSaved,
      search: { ...counted, startDate: year + '-01-01', category: 'savings' },
    },
    {
      key: 'capacity',
      label: text.capacity,
      value: f?.capacity,
      search: {
        ...counted,
        startDate: shiftMonth(state.month, -3) + '-01',
        endDate: monthRange(shiftMonth(state.month, -1)).endDate,
      },
    },
  ];
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      {/* Primary Hero Figure */}
      <div className="min-w-0">
        <div className="text-body font-medium text-muted">{heroLabel}</div>
        <div className="-ms-[3px]">
          {value == null ? (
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
                key={String(rewinding)}
                value={value}
                currency="ILS"
                size="hero"
                sign="auto"
                tone={value < 0 ? 'critical' : 'default'}
                instant={instantRoll || isScrubbing}
              />
            </Link>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-9 gap-y-3 pb-2">
        {figures.map((fig) => (
          <Link
            key={fig.key}
            to="/transactions"
            search={fig.search}
            data-home-figure={fig.key}
            className="focus-ring rounded-small"
          >
            <div className="text-small text-muted">{fig.label}</div>
            {fig.value == null ? (
              '—'
            ) : (
              <Amount value={fig.value} currency="ILS" size="sm" sign="auto" />
            )}
          </Link>
        ))}
      </div>
      <div
        className="flex w-full flex-wrap items-start gap-x-9 gap-y-2"
        data-home-comparison={
          comparison
            ? { more: comparison.delta, less: -comparison.delta, same: 0 }[comparison.kind]
            : undefined
        }
      >
        {f?.expected && !historical ? (
          <div className="opacity-70">
            <div className="text-small text-muted">{text.salary}</div>
            <Amount value={f.expected} currency="ILS" size="sm" />
          </div>
        ) : null}
        {f?.pending && !historical ? (
          <Link to="/transactions" search={{ ...counted, status: 'pending', direction: 'expense' }}>
            <div className="text-small text-muted">{text.pending}</div>
            <Amount value={f.pending} currency="ILS" size="sm" />
          </Link>
        ) : null}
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

        {/* Gross movements link to the same direction filters as Activity. */}
        {state.monthKind !== 'future' && (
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
            <div className="h-4 text-small whitespace-nowrap text-muted">
              {comparison && <MonthComparison {...comparison} />}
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

        {/* Still coming (what the month still expects in ILS, late charges included) */}
        {showStillComing && (
          <Link
            to="/recurring-payments"
            search={{ month: state.month }}
            inert={rewinding}
            data-home-live=""
            data-home-figure="stillComing"
            className="focus-ring group block rounded-small"
          >
            <div className="text-small font-medium text-muted transition-colors group-hover:text-ink">
              {text.stillComing}
            </div>
            {state.stillComing === null ? (
              <span className="font-display text-figure-sm text-faint">{text.missingFigure}</span>
            ) : (
              <Amount value={state.stillComing} currency="ILS" size="sm" sign="never" />
            )}
            <div className="h-4" />
          </Link>
        )}
      </div>
    </div>
  );
}
