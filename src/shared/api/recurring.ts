import { z } from 'zod';
import type { RecurringCharge } from '../subscription-calendar.js';
import type { OwnerType } from '../types.js';

export type RecurringFrequency = 'monthly' | 'everyTwoMonths';
export type RecurringDecision = 'include' | 'exclude' | 'auto';

export interface RecurringPayment {
  resourceVersion?: number;
  accountId: number;
  merchantKey: string;
  name: string;
  accountName: string;
  /** Category of the latest charge. Absent from an older Mac. */
  category?: string | null;
  /** Whose the latest charge is. Not sent to the phone. */
  expenseOwnerType?: OwnerType;
  expenseOwnerMemberId?: number | null;
  currencyCode: string;
  usualAmount: number;
  monthlyCost: number;
  annualCost: number;
  frequency: RecurringFrequency;
  occurrences: number;
  lastChargeDate: string;
  nextExpectedDate: string;
  confidence: 'likely' | 'possible';
  kind: 'subscription' | 'serviceBill';
  source: 'automatic' | 'manual' | 'suggestion' | 'excluded';
  /** Matched charges from the past year and expected ones for the next. */
  charges: RecurringCharge[];
}

export interface RecurringPaymentsResult {
  payments: RecurringPayment[];
  suggestions: RecurringPayment[];
  excluded: RecurringPayment[];
  totals: Array<{ currencyCode: string; monthlyCost: number; annualCost: number }>;
  asOfDate: string;
  classificationPending: boolean;
  classificationStatus?: 'pending' | 'complete' | 'unavailable';
}

export interface RecurringPaymentDetail {
  payment: RecurringPayment;
  previousAmount: number | null;
  changedOnDate: string | null;
  transactions: Array<{
    id: number;
    date: string;
    description: string;
    amount: number;
    inPattern: boolean;
  }>;
}

export const recurringDetailQuerySchema = z
  .object({
    accountId: z.coerce.number().int().positive(),
    currencyCode: z.string().min(1).max(10),
    merchantKey: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type RecurringDetailQuery = z.output<typeof recurringDetailQuerySchema>;

export const recurringDecisionCommandSchema = z
  .object({
    commandId: z.string().uuid(),
    expectedVersion: z.number().int().nonnegative(),
    accountId: z.number().int().positive(),
    currencyCode: z.string().min(1).max(10),
    merchantKey: z.string().regex(/^[a-f0-9]{64}$/),
    decision: z.enum(['include', 'exclude', 'auto']),
  })
  .strict();
export type RecurringDecisionCommand = z.input<typeof recurringDecisionCommandSchema>;

export interface RecurringDecisionReceipt {
  commandId: string;
  resourceVersion: number;
  decision: RecurringDecision;
}

export interface RecurringDecisionResponse {
  receipt: RecurringDecisionReceipt;
  result: RecurringPaymentsResult | null;
}
