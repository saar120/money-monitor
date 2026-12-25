export interface ActivityRow {
  description: string;
  /** Negative for spending. */
  amount: number;
  /** The label shown, for example `Groceries`. */
  category: string;
  needsReview: boolean;
  hasNote: boolean;
}

export interface TransactionDetails extends Pick<
  ActivityRow,
  'description' | 'amount' | 'needsReview'
> {
  category: string;
  owner: string;
  note: string;
  /** Empty when the bank date is used. */
  effectiveDate: string;
  included: boolean;
}

export interface ActivityFilters {
  category?: string;
  account?: string;
  owner?: string;
  direction?: 'Spending' | 'Income';
  inclusion?: 'Included' | 'Excluded';
  from?: string;
  to?: string;
  needsReview?: boolean;
}

export interface ActivityDriver {
  /** Opens Activity for the current month, or at a bookmarked address, and waits for the list or its error. */
  open(query?: Record<string, string>): Promise<void>;
  rows(): Promise<ActivityRow[]>;
  /** How many transactions match, including those not loaded yet. Waits until loaded; `0` when empty. */
  count(): Promise<number>;
  /** Totals in shekels over everything that matches and counts in reports. Waits until shown. */
  totals(): Promise<{ income: number; spending: number }>;
  /** The month on screen as `YYYY-MM`. */
  month(): Promise<string>;
  previousMonth(): Promise<void>;
  search(text: string): Promise<void>;
  /** Whether the search field has keyboard focus. */
  searchFocused(): Promise<boolean>;
  /** Whether this transaction's row, or the control that opens it, has keyboard focus. */
  rowFocused(description: string): Promise<boolean>;
  filter(filters: ActivityFilters): Promise<void>;
  clearFilters(): Promise<void>;
  sortBy(column: 'Date' | 'Description' | 'Amount'): Promise<void>;
  loadMore(): Promise<void>;
  /** Tries again after the list failed to load. */
  retryLoading(): Promise<void>;
  /** The error shown instead of the list when loading failed, or `null`. Ignores save errors. */
  loadError(): Promise<string | null>;

  /** Changes a category straight from the list. */
  setCategory(description: string, category: string): Promise<void>;

  openTransaction(description: string): Promise<void>;
  /** The transaction whose details are open, if any. */
  details(): Promise<TransactionDetails | null>;
  closeDetails(): Promise<void>;
  /** Edits the open transaction and saves. */
  edit(
    changes: Partial<
      Pick<TransactionDetails, 'category' | 'owner' | 'note' | 'effectiveDate' | 'included'>
    >,
  ): Promise<void>;
  /** Types into the note or effective date without leaving the field or saving. */
  draft(changes: Partial<Pick<TransactionDetails, 'note' | 'effectiveDate'>>): Promise<void>;
  /** The outcome of the last save: `'failed'` for save errors only (never list load errors), `'saved'`, or `'none'`. */
  saveState(): Promise<'saved' | 'failed' | 'none'>;
  /** Merchants named in failed-save banners above the list. */
  failedSaves(): Promise<string[]>;
  retrySave(description?: string): Promise<void>;
  /** Discards a failed save instead of retrying it. */
  discardSave(description?: string): Promise<void>;
  /** Marks the open transaction as reviewed. */
  confirmReview(): Promise<void>;

  /** Ticks every row with one of these descriptions. */
  select(...descriptions: string[]): Promise<void>;
  /** Shift-clicks the checkbox of the first matching row. */
  selectWithShift(description: string): Promise<void>;
  /** Descriptions of the currently selected rows, in list order. */
  selectedRows(): Promise<string[]>;
  selectedCount(): Promise<number>;
  categorizeSelectedWithAi(): Promise<void>;
  setSelectedCategory(category: string): Promise<void>;
  /** The message left by the last bulk change. */
  bulkMessage(): Promise<string | null>;
}
