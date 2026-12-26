import type { RecurringDecision, RecurringPayment } from '@shared/api/recurring';
import { ChevronRight } from 'lucide-react';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { paymentKey } from './model';
import { PaymentMark } from './PaymentMark';
import { subscriptionsTexts } from './texts';
import type { SubscriptionMenu } from './use-subscription-menu';

interface ExcludedSectionProps {
  excluded: readonly RecurringPayment[];
  busy: boolean;
  onOpen: (payment: RecurringPayment) => void;
  onDecide: (payment: RecurringPayment, decision: RecurringDecision) => void;
  menu: SubscriptionMenu;
}

export function ExcludedSection({ excluded, busy, onOpen, menu, onDecide }: ExcludedSectionProps) {
  const text = useText(subscriptionsTexts);

  if (excluded.length === 0) return null;

  return (
    <details data-subscriptions-excluded="" className="group">
      <summary className="inline-flex list-none items-center gap-1.5 rounded-control -ms-1.5 px-1.5 py-1 text-body font-medium text-muted hover:text-ink focus-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          size={14}
          aria-hidden
          className="transition-transform duration-160 ease-out group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90 motion-reduce:transition-none"
        />
        <span>{text.excludedCount(excluded.length)}</span>
      </summary>

      <ul className="mt-2 grid grid-cols-1">
        {excluded.map((payment) => (
          <li
            key={paymentKey(payment)}
            data-excluded-row={payment.name}
            onContextMenu={menu(payment, onOpen, undefined, false)}
            className="flex min-h-12 items-center gap-3 rounded-control -mx-3 px-3 row-hover"
          >
            <button
              type="button"
              onClick={() => onOpen(payment)}
              className="flex min-w-0 grow items-center gap-3 rounded-control py-1.5 text-start focus-ring-inset"
            >
              <PaymentMark payment={payment} size={32} className="opacity-70" />
              <Name data-payment-name="" className="text-body font-[550] text-muted">
                {payment.name}
              </Name>
            </button>
            <Button
              variant="quiet"
              size="md"
              disabled={busy}
              aria-label={text.undoNamed(payment.name)}
              onClick={() => onDecide(payment, 'auto')}
            >
              {text.undo}
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
