import type { RecurringDecision, RecurringPayment } from '@shared/api/recurring';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { contextMenu, type ContextMenuEntry } from '@/platform/context-menu';
import { toasts } from '@/ui/toast';
import { subscriptionsTexts } from './texts';

export type SubscriptionMenu = ReturnType<typeof useSubscriptionMenu>;

/** Right-click on a subscription in any of the page's lists. */
export function useSubscriptionMenu(
  busy: boolean,
  decide: (payment: RecurringPayment, decision: RecurringDecision) => void,
) {
  const text = useText(subscriptionsTexts);
  const format = useFormat();
  return (
    payment: RecurringPayment,
    open: (payment: RecurringPayment) => void,
    amount: number = payment.usualAmount,
    // An excluded one has nothing left to exclude.
    canExclude = true,
  ) =>
    contextMenu(() => {
      const entries: ContextMenuEntry[] = [{ label: text.open, run: () => open(payment) }];
      if (canExclude)
        entries.push({
          label: text.exclude,
          disabled: busy,
          run: () => decide(payment, 'exclude'),
        });
      entries.push('separator', {
        label: text.copyAmount,
        run: () =>
          void navigator.clipboard.writeText(format.amount(amount, payment.currencyCode)).then(
            () => toasts.add({ title: text.copied }),
            () => toasts.add({ title: text.copyFailed }),
          ),
      });
      return entries;
    });
}
