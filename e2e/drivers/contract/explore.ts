/** An amount in shekels under a name; negative is spending. */
export interface NamedAmount {
  name: string;
  amount: number;
}

export interface MonthAmount {
  /** `YYYY-MM`. */
  month: string;
  amount: number;
}

/** Where the money of one month went. */
export interface ExploreOverview {
  month: string;
  /** Shekels spent, before refunds. */
  spent: number;
  /** Every category that counts as spending, net of refunds, in the order shown. */
  categories: NamedAmount[];
  /** The category that moved most since the previous month; a positive change is more spending. */
  largestChange: { name: string; change: number } | null;
  /** Latest first; amounts are before refunds. */
  recentMonths: MonthAmount[];
}

export interface CategoryPage extends NamedAmount {
  month: string;
  /** Compared with the previous month; positive is more spending. */
  change: number;
  /** Oldest first. */
  history: MonthAmount[];
  recent: { description: string; amount: number }[];
  merchants: NamedAmount[];
}

export interface MerchantPage extends NamedAmount {
  month: string;
  change: number;
  transactions: { description: string; amount: number }[];
}

export interface ExploreDriver {
  /** Opens the overview for the current month, or for `month` as from a bookmark. */
  open(month?: string): Promise<void>;
  /** The overview, once it has loaded. */
  overview(): Promise<ExploreOverview | null>;
  /** The open category, once it has loaded. */
  category(): Promise<CategoryPage | null>;
  /** The open merchant, once it has loaded. */
  merchant(): Promise<MerchantPage | null>;

  /** Moves whichever page is open to the month before. */
  previousMonth(): Promise<void>;
  openCategory(name: string): Promise<void>;
  openLargestChange(): Promise<void>;
  openMerchant(name: string): Promise<void>;
  /** Opens one of the transactions listed for the category or merchant. */
  openTransaction(description: string): Promise<void>;
  /** Goes to all transactions behind the open category. */
  openAllTransactions(): Promise<void>;
  /** Goes from a merchant to its category, or from a category to the overview. */
  up(): Promise<void>;

  /** How far back the category's history goes. */
  showHistory(months: 3 | 6 | 12): Promise<void>;
  /** Moves the open category to a month picked from its history. */
  openHistoryMonth(month: string): Promise<void>;

  openComparison(): Promise<void>;
  openCashFlow(): Promise<void>;

  /** The error shown instead of the page, if any. */
  loadError(): Promise<string | null>;
  retryLoading(): Promise<void>;
}
