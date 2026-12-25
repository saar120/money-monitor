export type BudgetPeriod = 'monthly' | 'yearly';

export interface BudgetRow {
  name: string;
  spent: number;
  limit: number;
  /** Never below zero. */
  left: number;
  percent: number;
  /** `near` once the alert level is reached, `over` once more than the limit is spent. */
  state: 'fine' | 'near' | 'over';
}

export interface BudgetForm {
  name: string;
  amount: string;
  period: BudgetPeriod;
  /** The labels of the chosen categories. */
  categories: string[];
  /** The percent that sets off the alert, or `null` when alerts are off. */
  alertAt: string | null;
}

export interface BudgetTransaction {
  description: string;
  amount: number;
  date: string;
}

export interface BudgetsDriver {
  /** Opens Budgets for the current month, or at a bookmarked address. */
  open(query?: Record<string, string>): Promise<void>;
  previousMonth(): Promise<void>;
  /** Shows the budgets of this kind, when there are both. */
  show(period: BudgetPeriod): Promise<void>;
  /** The budgets being shown. */
  rows(): Promise<BudgetRow[]>;
  /** Whether the empty state is shown because there are no budgets yet. */
  isEmpty(): Promise<boolean>;
  /** The sums over the budgets being shown. */
  totals(): Promise<{ limit: number; spent: number; left: number }>;
  /** Whether the page says that it could not load. */
  failedToLoad(): Promise<boolean>;
  retryLoading(): Promise<void>;

  /** The purchases a budget counts, newest first. Opens them if needed. */
  transactions(budget: string): Promise<BudgetTransaction[]>;
  /** Follows one of those purchases to its details. */
  openTransaction(description: string): Promise<void>;

  startNew(): Promise<void>;
  /** Opens the new-budget form from the empty state. */
  startFirst(): Promise<void>;
  startEditing(name: string): Promise<void>;
  /** Fills in the open form; `categories` replaces the choice. */
  fill(changes: Partial<BudgetForm>): Promise<void>;
  /** What the open form holds, or `null` when none is open. */
  form(): Promise<BudgetForm | null>;
  canSave(): Promise<boolean>;
  save(): Promise<void>;
  /** Why the open form could not be saved, if so. */
  saveError(): Promise<string | null>;
  cancel(): Promise<void>;
  /** Deletes the budget, after confirming. */
  remove(name: string): Promise<void>;
  /** Why deleting failed inside the open confirmation dialog, if so. */
  deleteError(): Promise<string | null>;
  /** Confirms again in an already-open delete dialog. */
  confirmDelete(): Promise<void>;
  /** Cancels an open delete dialog. */
  cancelDelete(): Promise<void>;
}
