import type { NamedAmount } from './explore.ts';

export interface ComparedMonth {
  /** `YYYY-MM`. */
  month: string;
  /** Shekels spent, before refunds. */
  spent: number;
  /** Net of refunds, in the order shown. */
  categories: NamedAmount[];
}

export interface ComparisonDriver {
  /** Opens the comparison ending at the current month, or at `month` as from a bookmark. */
  open(month?: string): Promise<void>;
  /** The months side by side, oldest first, with shekels spent in each. */
  months(): Promise<{ month: string; spent: number }[]>;
  showMonths(count: 3 | 6 | 12): Promise<void>;
  selectMonth(month: string): Promise<void>;
  /** The month whose breakdown is shown, once it has loaded. */
  selected(): Promise<ComparedMonth | null>;
  openCategory(name: string): Promise<void>;
  /** Goes to the overview of the selected month. */
  up(): Promise<void>;

  /** The error shown instead of the comparison, if any. */
  loadError(): Promise<string | null>;
  retryLoading(): Promise<void>;
}
