import { Link, linkOptions } from '@tanstack/react-router';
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
}

export function HomeHero({ rewinding, state, today, scope, scrubDay, instantRoll }: HomeHeroProps) {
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
  const counted = {
    startDate: range.startDate,
    endDate: historical
      ? state.month + '-' + String(scrubDay ?? state.day).padStart(2, '0')
      : range.endDate,
    status: 'completed',
    inclusion: 'included',
    owner: scope ?? undefined,
  } as const;
  const heroTarget = linkOptions({
    to: '/transactions',
    search: { ...counted, status: undefined },
  });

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
    </div>
  );
}
