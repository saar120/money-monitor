import { z } from 'zod';
import type { ReviewUndo } from '../transaction-review.js';
import { OWNER_SOURCES, type Transaction } from '../types.js';
import {
  accountTypeSchema,
  commandIdentitySchema,
  ownerTypeSchema,
  queryFlagSchema,
  type Pagination,
} from './common.js';

export type { Transaction };

const queryDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/);

// ── Reading ──

export const transactionQuerySchema = z.object({
  accountId: z.coerce.number().int().positive().optional(),
  accountType: accountTypeSchema.optional(),
  startDate: queryDate.optional(),
  endDate: queryDate.optional(),
  category: z.string().optional(),
  status: z.enum(['completed', 'pending']).optional(),
  needsReview: queryFlagSchema.optional(),
  ignored: queryFlagSchema.optional(),
  minAmount: z.coerce.number().optional(),
  maxAmount: z.coerce.number().optional(),
  includeMerchants: queryFlagSchema.optional(),
  search: z.string().max(200).optional(),
  ownerType: z.enum(['all', ...ownerTypeSchema.options]).optional(),
  ownerMemberId: z.coerce.number().int().positive().optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  sortBy: z.enum(['date', 'chargedAmount', 'description', 'processedDate']).default('date'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
export type TransactionQuery = Partial<z.output<typeof transactionQuerySchema>>;

/** Completed, included amounts over every match, not only the loaded page. */
export interface LedgerTotal {
  currency: string;
  income: number;
  /** Positive. */
  expense: number;
}

export interface TransactionsResponse {
  /** All-date description matches, independent of ledger filters and pagination. */
  merchants?: string[];
  transactions: Transaction[];
  totals: LedgerTotal[];
  pagination: Pagination;
  /** Names the open database. Send it back with bulk work, which fails if the data was switched. */
  contextToken: string;
}

export interface TransactionResponse {
  transaction: Transaction;
}

export interface ReviewCountResponse {
  count: number;
}

export const activitySinceQuerySchema = z.object({ since: z.iso.datetime() });
export interface ActivitySinceResponse {
  transactions: number;
  spent: number;
}

export interface TransactionCapabilitiesResponse {
  commands: string[];
}

// ── Changing one transaction ──

const realDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(value + 'T00:00:00.000Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  });

export const transactionPatchSchema = z
  .object({
    category: z.string().trim().min(1).max(80).nullable().optional(),
    ignored: z.boolean().optional(),
    effectiveDate: realDate.nullable().optional(),
    reviewed: z.literal(true).optional(),
    note: z
      .string()
      .trim()
      .max(500)
      .transform((value) => value || null)
      .nullable()
      .optional(),
    confidence: z.number().min(0).max(1).optional(),
    reviewReason: z.string().trim().min(1).max(500).optional(),
    owner: z
      .object({
        type: ownerTypeSchema,
        memberId: z.number().int().positive().nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type TransactionPatch = z.input<typeof transactionPatchSchema>;

export const transactionCommandSchema = commandIdentitySchema
  .extend({
    patch: transactionPatchSchema.refine((value) => Object.keys(value).length > 0),
  })
  .strict();
export type TransactionCommand = z.input<typeof transactionCommandSchema>;

export interface TransactionCommandResponse {
  commandId: string;
  transaction: Transaction;
}

// ── Review ──

const reviewStateSchema = z.object({
  category: z.string().max(50).nullable(),
  categorySource: z.enum(['legacy', 'manual', 'local', 'provider']).default('legacy'),
  effectiveDate: z.iso.date().nullable(),
  expenseOwnerType: ownerTypeSchema,
  expenseOwnerMemberId: z.number().int().positive().nullable(),
  ownerSource: z.enum(OWNER_SOURCES),
  ownerConfidence: z.number().min(0).max(1).nullable(),
  ownerReviewReason: z.string().nullable(),
  ignored: z.boolean(),
  inclusionSource: z.enum(['category', 'manual', 'legacy']),
  needsReview: z.boolean(),
  reviewReason: z.string().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
});

export const reviewDecisionSchema = commandIdentitySchema.extend({
  /** What the person saw when deciding. The decision fails if any of it changed. */
  expected: reviewStateSchema,
  category: z
    .string()
    .min(1)
    .max(50)
    .refine((value) => value !== 'uncategorized', 'Choose a category'),
  ownerType: ownerTypeSchema,
  ownerMemberId: z.number().int().positive().nullable().optional(),
  included: z.boolean().optional(),
  effectiveDate: z.iso.date().nullable().optional(),
});
export type ReviewDecision = z.input<typeof reviewDecisionSchema>;

export interface ReviewDecisionResponse {
  transaction: Transaction;
  undo: ReviewUndo;
}

export const undoReviewDecisionSchema = commandIdentitySchema.extend({
  afterVersion: z.number().int().positive(),
  before: reviewStateSchema,
  after: reviewStateSchema,
});
export type UndoReviewDecision = z.input<typeof undoReviewDecisionSchema>;
