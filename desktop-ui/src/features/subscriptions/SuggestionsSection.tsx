import type { RecurringDecision, RecurringPayment } from '@shared/api/recurring';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { earliestChargeDate, paymentKey } from './model';
import { PaymentMark } from './PaymentMark';
import { subscriptionsTexts } from './texts';

interface SuggestionsSectionProps {
  suggestions: readonly RecurringPayment[];
  busy: boolean;
  onOpen: (payment: RecurringPayment) => void;
  onDecide: (payment: RecurringPayment, decision: RecurringDecision) => void;
}

export function SuggestionsSection({
  suggestions,
  busy,
  onOpen,
  onDecide,
}: SuggestionsSectionProps) {
  const format = useFormat();
  const text = useText(subscriptionsTexts);

  if (suggestions.length === 0) return null;

  return (
    <section aria-label={text.reviewRecurring} data-subscriptions-suggestions="">
      <h2 className="mb-3 text-[13px]/[18px] font-semibold text-ink">{text.isThisSubscription}</h2>
      <div className="flex flex-wrap gap-3">
        {suggestions.map((payment) => {
          const earliest = earliestChargeDate(payment);
          const sinceLabel = earliest
            ? text.chargesSince(payment.occurrences, format.monthParts(earliest.slice(0, 7)).month)
            : text.chargesCount(payment.occurrences);

          return (
            <article
              key={paymentKey(payment)}
              data-suggestion-card={payment.name}
              className="flex w-[260px] max-w-full flex-col gap-3 rounded-card bg-fill p-4"
            >
              <button
                type="button"
                onClick={() => onOpen(payment)}
                className="-m-1.5 flex flex-col gap-2.5 rounded-control p-1.5 text-start row-hover focus-ring"
              >
                <div className="flex w-full items-center gap-3">
                  <PaymentMark payment={payment} size={32} />
                  <Amount
                    value={payment.usualAmount}
                    currency={payment.currencyCode}
                    size="body"
                    sign="never"
                    className="ms-auto shrink-0 ps-3"
                  />
                </div>
                <div className="min-w-0">
                  <Name data-payment-name="" className="text-body font-[550] text-ink">
                    {payment.name}
                  </Name>
                  <span className="mt-0.5 block truncate text-small text-muted">{sinceLabel}</span>
                </div>
              </button>

              <div className="flex items-center gap-2 pt-0.5">
                <Button
                  variant="primary"
                  size="md"
                  disabled={busy}
                  aria-label={text.includeNamed(payment.name)}
                  onClick={() => onDecide(payment, 'include')}
                >
                  {text.include}
                </Button>
                <Button
                  variant="quiet"
                  size="md"
                  disabled={busy}
                  aria-label={text.notRecurringNamed(payment.name)}
                  onClick={() => onDecide(payment, 'exclude')}
                >
                  {text.notRecurring}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
