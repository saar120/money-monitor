export interface MonthFlow {
  /** `YYYY-MM`. */
  month: string;
  income: number;
  spent: number;
}

export interface CashFlowDriver {
  /** Opens cash flow ending at the current month, or at `month` as from a bookmark. */
  open(month?: string): Promise<void>;
  /** The months side by side, oldest first. */
  months(): Promise<MonthFlow[]>;
  showMonths(count: 3 | 6 | 12): Promise<void>;
  selectMonth(month: string): Promise<void>;
  /** The chosen month in shekels, once it has loaded. */
  selected(): Promise<
    | (MonthFlow & {
        /** Income minus spending. */
        left: number;
        /** `left` compared with the previous month; `null` when there is nothing to compare. */
        change: number | null;
      })
    | null
  >;
  /** All the months shown, added up. */
  period(): Promise<{ income: number; spent: number; left: number; averageLeft: number }>;
  /** Goes to the overview of the chosen month. */
  up(): Promise<void>;

  /** Whether the diagram of where the money went is on screen. */
  showsFlow(): Promise<boolean>;
  /** The error shown for the whole page or for the diagram, if any. */
  loadError(): Promise<string | null>;
  retryLoading(): Promise<void>;
}
