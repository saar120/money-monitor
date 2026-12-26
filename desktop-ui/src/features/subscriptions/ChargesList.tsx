import type { RecurringPayment } from '@shared/api/recurring';
import { isLate, type CalendarEntry } from '@shared/subscription-calendar';
import { Check } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { LateLabel } from '@/domain/LateLabel';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import type { Month } from '@/lib/month';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { paymentKey } from './model';
import { PaymentMark } from './PaymentMark';
import { subscriptionsTexts } from './texts';
import type { SubscriptionMenu } from './use-subscription-menu';
import { prefersReducedMotion } from '@/lib/motion';

interface ChargesListProps {
  charges: readonly CalendarEntry<RecurringPayment>[];
  month: Month;
  today: string;
  selectedDay: number | null;
  onClearDay: () => void;
  onOpen: (payment: RecurringPayment) => void;
  instant: boolean;
  menu: SubscriptionMenu;
}

export function ChargesList({
  charges,
  month,
  today,
  selectedDay,
  onClearDay,
  onOpen,
  menu,
  instant,
}: ChargesListProps) {
  const format = useFormat();
  const text = useText(subscriptionsTexts);
  const listRef = useRef<HTMLDivElement>(null);
  const prevKeyRef = useRef(`${month}:${selectedDay ?? 'all'}`);

  const viewKey = `${month}:${selectedDay ?? 'all'}`;

  useLayoutEffect(() => {
    const previous = prevKeyRef.current;
    prevKeyRef.current = viewKey;
    if (previous === viewKey || instant || prefersReducedMotion()) return;
    const node = listRef.current;
    if (!node) return;
    for (const anim of node.getAnimations()) anim.cancel();
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
  }, [viewKey, instant]);

  const { month: monthName } = format.monthParts(month);
  const selectedIso =
    selectedDay !== null ? `${month}-${String(selectedDay).padStart(2, '0')}` : null;

  return (
    <div ref={listRef} className="flex min-w-0 flex-col">
      {selectedIso && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="truncate text-small font-medium text-muted">
            {format.weekdayDate(selectedIso)}
          </span>
          <Button variant="quiet" size="md" onClick={onClearDay} className="-me-2.5 text-small">
            {text.showAll}
          </Button>
        </div>
      )}

      {charges.length === 0 ? (
        <p className="py-12 text-center text-body text-muted">{text.noChargesInMonth(monthName)}</p>
      ) : (
        <ul data-charges-list="" className="grid grid-cols-1">
          {charges.map((entry) => {
            const charged = entry.status === 'charged';
            const state = isLate(entry, today) ? (
              <LateLabel />
            ) : charged ? (
              <Check
                size={12}
                strokeWidth={3}
                aria-label={text.charged}
                className="shrink-0 text-positive"
              />
            ) : null;
            const key = `${paymentKey(entry.payment)}:${entry.date}:${entry.status}`;
            return (
              <li
                key={key}
                data-charge-row=""
                onContextMenu={menu(entry.payment, onOpen, entry.amount)}
                data-charge-date={entry.date}
                data-charge-status={entry.status}
              >
                <button
                  type="button"
                  onClick={() => onOpen(entry.payment)}
                  className="-mx-3 flex min-h-[54px] w-[calc(100%+1.5rem)] items-center gap-3 rounded-control px-3 py-1.5 text-start row-hover focus-ring-inset"
                >
                  <PaymentMark
                    payment={entry.payment}
                    size={32}
                    className={charged ? 'opacity-90' : undefined}
                  />
                  <span className="min-w-0 grow">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Name
                        data-charge-name=""
                        className={cn('text-body font-[550]', charged ? 'text-muted' : 'text-ink')}
                      >
                        {entry.payment.name}
                      </Name>
                      {selectedIso && <span className="text-small">{state}</span>}
                    </span>
                    {/* The day's own heading already says the date. */}
                    {!selectedIso && (
                      <span className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-small text-muted">
                        <span className="truncate">{format.weekdayDate(entry.date)}</span>
                        {state}
                      </span>
                    )}
                  </span>
                  <Amount
                    value={entry.amount}
                    currency={entry.payment.currencyCode}
                    size="body"
                    sign="never"
                    tone={charged ? 'muted' : 'default'}
                    className="ms-auto shrink-0 ps-3"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
