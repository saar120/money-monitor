export interface ReviewItem {
  description: string;
  /** Negative for spending. */
  amount: number;
}

/** The choices the user makes about a transaction before confirming it. */
export interface ReviewChoices {
  /** The label shown, for example `Groceries`. */
  category: string;
  owner: string;
  /** Empty when the bank date is used. */
  effectiveDate: string;
  included: boolean;
}

export interface ReviewCard extends ReviewItem, ReviewChoices {
  /** Why the app is unsure. */
  reason: string;
  /** Categories offered as one-step answers. */
  suggestions: string[];
  /** Whether it can be confirmed as it stands; a category is required. */
  ready: boolean;
}

export interface ReviewDriver {
  /** Opens Review, optionally at one transaction, as from a link. */
  open(transactionId?: number): Promise<void>;
  /** The transactions to work through, in order, without the skipped ones. */
  queue(): Promise<ReviewItem[]>;
  /** Everything still waiting, skipped ones included, and the work done in this visit. */
  progress(): Promise<{ waiting: number; reviewed: number; skipped: number }>;
  /** Which page of the queue is open, or `null` when everything fits on one page. */
  page(): Promise<{ current: number; total: number } | null>;
  nextPage(): Promise<void>;
  previousPage(): Promise<void>;
  /** The transaction being decided, if any. */
  current(): Promise<ReviewCard | null>;
  select(description: string): Promise<void>;

  /** Changes the choices without saving them. */
  choose(choices: Partial<ReviewChoices>): Promise<void>;
  /** Saves the choices and moves on. */
  confirm(): Promise<void>;
  /** Answers with a suggested category, which saves and moves on in one step. */
  acceptSuggestion(category: string): Promise<void>;
  /** Leaves the transaction for later in this visit. */
  skip(): Promise<void>;
  /** Brings the skipped transactions back. */
  reviewSkipped(): Promise<void>;
  /** Takes back the last confirmed decision. */
  undo(): Promise<void>;

  /** Whether the app says that nothing waits for review any more. */
  allDone(): Promise<boolean>;
  /** Whether the last action or load failed. */
  failed(): Promise<boolean>;
  /** Follows the way out offered after a failure: repeats a change with an unknown outcome, or loads what is saved now. */
  recover(): Promise<void>;
}
