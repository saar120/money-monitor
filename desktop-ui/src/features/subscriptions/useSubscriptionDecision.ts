import type {
  RecurringDecision,
  RecurringDecisionCommand,
  RecurringPayment,
} from '@shared/api/recurring';
import { useState } from 'react';
import { useCommand, type CommandPayload } from '@/api/command';
import { ApiError, outcomeUnknown } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import { decideRecurringPayment } from '@/api/recurring';
import { useText } from '@/i18n/text';
import { paymentKey } from './model';
import { subscriptionsTexts } from './texts';

interface PendingDecision {
  key: string;
  decision: RecurringDecision;
  payment: RecurringPayment;
  payload: CommandPayload<RecurringDecisionCommand>;
}

export interface SubscriptionDecisionController {
  decide: (payment: RecurringPayment, decision: RecurringDecision) => void;
  retry: () => void;
  dismiss: () => void;
  isSaving: boolean;
  hasPending: boolean;
  errorMessage: string | null;
}

/**
 * Coordinates idempotent recurring-payment decisions.
 * On a lost reply or 5xx, locks further decisions until the uncertain one is retried (reusing its
 * exact `commandId` and `expectedVersion`) or explicitly dismissed. On a 409 conflict, reloads the
 * server's authoritative list and clears the lock.
 */
export function useSubscriptionDecision(): SubscriptionDecisionController {
  const text = useText(subscriptionsTexts);
  const command = useCommand(decideRecurringPayment);
  const [pending, setPending] = useState<PendingDecision | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function decide(payment: RecurringPayment, decision: RecurringDecision) {
    if (command.isPending) return;
    const key = paymentKey(payment);

    if (pending && (pending.key !== key || pending.decision !== decision)) {
      setErrorMessage(text.retryPreviousFirst);
      return;
    }

    const payload: CommandPayload<RecurringDecisionCommand> = pending?.payload ?? {
      expectedVersion: payment.resourceVersion ?? 0,
      accountId: payment.accountId,
      currencyCode: payment.currencyCode,
      merchantKey: payment.merchantKey,
      decision,
    };

    const current: PendingDecision = pending ?? { key, decision, payment, payload };
    setErrorMessage(null);

    command.mutate(payload, {
      onSuccess: (saved) => {
        setPending(null);
        setErrorMessage(null);
        if (!saved.result) {
          void queryClient.invalidateQueries({ queryKey: ['recurring', 'list'] });
        }
      },
      onError: (cause) => {
        if (outcomeUnknown(cause)) {
          setPending(current);
          setErrorMessage(text.saveFailed);
          return;
        }
        setPending(null);
        command.reset();
        if (cause instanceof ApiError && cause.code === 'mutation_conflict') {
          void queryClient.refetchQueries({ queryKey: ['recurring', 'list'] });
        }
        setErrorMessage(text.saveFailed);
      },
    });
  }

  function retry() {
    if (!pending || command.isPending) return;
    decide(pending.payment, pending.decision);
  }

  function dismiss() {
    if (command.isPending) return;
    setPending(null);
    setErrorMessage(null);
    command.reset();
  }

  return {
    decide,
    retry,
    dismiss,
    isSaving: command.isPending,
    hasPending: pending !== null,
    errorMessage,
  };
}
