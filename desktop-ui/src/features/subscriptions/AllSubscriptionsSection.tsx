import type { RecurringDecision, RecurringPayment } from '@shared/api/recurring';
import { isLate } from '@shared/subscription-calendar';
import { MoreHorizontal } from 'lucide-react';
import { LateLabel } from '@/domain/LateLabel';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem } from '@/ui/Menu';
import { Name } from '@/ui/Name';
import { paymentKey, sortPaymentsByYearlyCost } from './model';
import { PaymentMark } from './PaymentMark';
import { subscriptionsTexts } from './texts';
import type { SubscriptionMenu } from './use-subscription-menu';

interface AllSubscriptionsSectionProps {
  payments: readonly RecurringPayment[];
  today: string;
  busy: boolean;
  onOpen: (payment: RecurringPayment) => void;
  onDecide: (payment: RecurringPayment, decision: RecurringDecision) => void;
  menu: SubscriptionMenu;
}

export function AllSubscriptionsSection({
  payments,
  today,
  busy,
  onOpen,
  menu,
  onDecide,
}: AllSubscriptionsSectionProps) {
  const format = useFormat();
  const text = useText(subscriptionsTexts);

  if (payments.length === 0) return null;

  const sorted = sortPaymentsByYearlyCost(payments);

  return (
    <section aria-label={text.subscriptions} data-subscriptions-list="">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 className="text-[13px]/[18px] font-semibold text-ink">{text.allSubscriptions}</h2>
        <div
          aria-hidden
          className="hidden items-baseline gap-4 pe-[34px] text-micro text-faint @[560px]:flex"
        >
          <span className="min-w-24 text-end">{text.usualCharge}</span>
          <span className="min-w-28 text-end">{text.aYear}</span>
        </div>
      </div>
      <ul className="grid grid-cols-1">
        {sorted.map((payment) => {
          const frequency =
            payment.frequency === 'everyTwoMonths' ? text.everyTwoMonths : text.monthly;
          const next = isLate({ date: payment.nextExpectedDate, status: 'expected' }, today) ? (
            <LateLabel />
          ) : (
            text.nextDate(format.date(payment.nextExpectedDate))
          );

          return (
            <li
              key={paymentKey(payment)}
              data-subscription-row={payment.name}
              onContextMenu={menu(payment, onOpen)}
              className="flex min-h-12 items-center gap-1 rounded-control -mx-3 px-3 row-hover"
            >
              <button
                type="button"
                onClick={() => onOpen(payment)}
                className="flex min-w-0 grow items-center gap-3 rounded-control py-1.5 text-start focus-ring-inset"
              >
                <PaymentMark payment={payment} size={32} />
                <span className="min-w-0 grow">
                  <Name data-payment-name="" className="text-body font-[550] text-ink">
                    {payment.name}
                  </Name>
                  <span className="flex gap-1 text-small text-muted @[860px]:hidden">
                    <span className="shrink-0">{frequency} ·</span>
                    <Name>{payment.accountName}</Name>
                    <span className="shrink-0">· {next}</span>
                  </span>
                </span>

                <span className="hidden shrink-0 items-center gap-4 text-small text-muted @[860px]:flex">
                  <span className="w-28 truncate">{frequency}</span>
                  <Name className="w-40">{payment.accountName}</Name>
                  <span className="w-24 truncate">{next}</span>
                </span>

                <span className="flex shrink-0 items-baseline gap-4 ps-3">
                  <span className="inline-flex min-w-24 justify-end">
                    <Amount
                      value={payment.usualAmount}
                      currency={payment.currencyCode}
                      size="body"
                      sign="never"
                    />
                  </span>
                  <span className="hidden min-w-28 justify-end @[560px]:inline-flex">
                    <Amount
                      value={payment.annualCost}
                      currency={payment.currencyCode}
                      size="small"
                      sign="never"
                      tone="muted"
                    />
                  </span>
                </span>
              </button>

              <Menu
                align="end"
                trigger={
                  <IconButton
                    label={text.actionsFor(payment.name)}
                    tooltip={false}
                    disabled={busy}
                    className="shrink-0"
                  >
                    <MoreHorizontal size={16} aria-hidden />
                  </IconButton>
                }
              >
                <MenuItem
                  tone="critical"
                  disabled={busy}
                  onClick={() => onDecide(payment, 'exclude')}
                >
                  {text.exclude}
                </MenuItem>
              </Menu>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
