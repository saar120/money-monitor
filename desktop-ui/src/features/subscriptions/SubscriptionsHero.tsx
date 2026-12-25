import type { RecurringPaymentsResult } from '@shared/api/recurring';
import type { CalendarHeadline } from '@shared/subscription-calendar';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import type { Month } from '@/lib/month';
import { Amount } from '@/ui/Amount';
import { RollingAmount } from '@/ui/RollingAmount';
import { heroSideTotals } from './model';
import { subscriptionsTexts } from './texts';

interface SubscriptionsHeroProps {
  headline: CalendarHeadline;
  month: Month;
  totals: RecurringPaymentsResult['totals'];
  instant: boolean;
}

export function SubscriptionsHero({ headline, month, totals, instant }: SubscriptionsHeroProps) {
  const format = useFormat();
  const text = useText(subscriptionsTexts);
  const { month: monthName } = format.monthParts(month);
  const side = heroSideTotals(totals);

  const label =
    headline.kind === 'remaining'
      ? text.remainingThisMonth
      : headline.kind === 'due'
        ? text.dueIn(monthName)
        : text.chargedIn(monthName);

  const primaryHeadline = headline.totals[0];
  const extraHeadlines = headline.totals.slice(1);

  return (
    <div className="flex flex-col gap-5 @[680px]:flex-row @[680px]:items-end @[680px]:justify-between">
      <div aria-live="polite" data-subscriptions-hero="" className="min-w-0">
        <div className="text-body text-muted">{label}</div>
        {primaryHeadline && (
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <RollingAmount
              value={primaryHeadline.amount}
              currency={primaryHeadline.currencyCode}
              size="hero"
              sign="never"
              instant={instant}
            />
            {extraHeadlines.map((extra) => (
              <RollingAmount
                key={extra.currencyCode}
                value={extra.amount}
                currency={extra.currencyCode}
                size="md"
                sign="never"
                tone="muted"
                instant={instant}
              />
            ))}
          </div>
        )}
      </div>

      {side.primary && (
        <dl
          data-subscriptions-estimate=""
          className="flex flex-wrap items-end gap-x-9 gap-y-3 @[680px]:pb-2"
        >
          <div>
            <dt className="text-small text-muted">{text.estimatedMonthly}</dt>
            <dd data-estimate-monthly="">
              <Amount
                value={side.primary.monthlyCost}
                currency={side.primary.currencyCode}
                size="sm"
                sign="never"
              />
            </dd>
          </div>
          <div>
            <dt className="text-small text-muted">{text.aYear}</dt>
            <dd data-estimate-yearly="">
              <Amount
                value={side.primary.annualCost}
                currency={side.primary.currencyCode}
                size="sm"
                sign="never"
              />
            </dd>
          </div>
          {side.others.map((other) => (
            <div key={other.currencyCode}>
              <dt className="text-small text-muted">{text.inCurrency(other.currencyCode)}</dt>
              <dd data-estimate-currency={other.currencyCode}>
                <Amount
                  value={other.monthlyCost}
                  currency={other.currencyCode}
                  size="sm"
                  sign="never"
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
