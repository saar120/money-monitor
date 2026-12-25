import type {
  RecurringDecision,
  RecurringDecisionCommand,
  RecurringDecisionReceipt,
  RecurringDecisionResponse,
  RecurringDetailQuery,
  RecurringFrequency,
  RecurringPayment,
  RecurringPaymentDetail,
  RecurringPaymentsResult,
} from '@shared/api/recurring';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';
import { queryClient } from './query-client';

export type {
  RecurringDecision,
  RecurringDecisionCommand,
  RecurringDecisionReceipt,
  RecurringDetailQuery,
  RecurringFrequency,
  RecurringPayment,
  RecurringPaymentDetail,
  RecurringPaymentsResult,
};

export const recurringQueries = {
  list: () =>
    queryOptions({
      queryKey: ['recurring', 'list'],
      queryFn: ({ signal }) => http.get<RecurringPaymentsResult>('/recurring-payments', { signal }),
    }),

  detail: (identity: RecurringDetailQuery) =>
    queryOptions({
      queryKey: ['recurring', 'detail', identity],
      queryFn: ({ signal }) =>
        http.get<RecurringPaymentDetail>('/recurring-payments/detail', {
          query: identity,
          signal,
        }),
    }),
};

/** Saves a recurring payment include/exclude/auto decision. Use with `useCommand`. */
export const decideRecurringPayment = mutationOptions({
  mutationFn: (command: RecurringDecisionCommand) =>
    http.put<RecurringDecisionResponse>('/recurring-payments/decision', command),
  onSuccess: ({ result }) => {
    if (result) queryClient.setQueryData(['recurring', 'list'], result);
  },
  meta: { changes: ['recurring'], showsOwnError: true },
});
