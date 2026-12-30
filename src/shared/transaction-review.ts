import type { OwnerSource, OwnerType } from './types.js';

/** Reasons the app itself writes. The interface translates them; an AI's own words stay as they are. */
export const LOW_CONFIDENCE_REASON = 'Low confidence categorization';
export const NO_CATEGORY_REASON = 'Choose a category';

/** Fields owned by a review decision; bank data is never part of its Undo. */
export interface TransactionReviewState {
  category: string | null;
  categorySource?: 'legacy' | 'manual' | 'local' | 'provider';
  effectiveDate: string | null;
  expenseOwnerType: OwnerType;
  expenseOwnerMemberId: number | null;
  ownerSource: OwnerSource;
  ownerConfidence: number | null;
  ownerReviewReason: string | null;
  ignored: boolean;
  inclusionSource: 'category' | 'manual' | 'legacy';
  needsReview: boolean;
  reviewReason: string | null;
  confidence: number | null;
}

export const reviewFields = [
  'category',
  'categorySource',
  'effectiveDate',
  'expenseOwnerType',
  'expenseOwnerMemberId',
  'ownerSource',
  'ownerConfidence',
  'ownerReviewReason',
  'ignored',
  'inclusionSource',
  'needsReview',
  'reviewReason',
  'confidence',
] as const satisfies ReadonlyArray<keyof TransactionReviewState>;

export function reviewState(
  transaction: Omit<TransactionReviewState, 'inclusionSource'> & {
    inclusionSource?: TransactionReviewState['inclusionSource'];
  },
): TransactionReviewState {
  return Object.fromEntries(
    reviewFields.map((key) => [
      key,
      key === 'inclusionSource' || key === 'categorySource'
        ? (transaction[key] ?? 'legacy')
        : transaction[key],
    ]),
  ) as unknown as TransactionReviewState;
}

export interface ReviewUndo {
  before: TransactionReviewState;
  after: TransactionReviewState;
  afterVersion: number;
}
