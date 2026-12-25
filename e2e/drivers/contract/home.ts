/** The month's headline amounts in shekels; `null` while unknown, which is not the same as zero. */
export interface HomeFigures {
  spending: number | null;
  income: number | null;
  /** Income minus spending. */
  cashFlow: number | null;
  /** Always the whole household today, whatever month or owner is chosen. */
  netWorth: number | null;
}

/** What Home asks the user to look at. */
export interface HomeAttention {
  /** Transactions waiting for review. */
  toReview: number;
  /** Names of budgets close to or over their limit. */
  budgets: string[];
  /** How many accounts have not been synced for too long. */
  staleAccounts: number;
  /** What was added since Home was last opened. */
  sinceLastVisit: { transactions: number; spent: number } | null;
  /** Home could not check everything, so an empty list does not mean all is well. */
  incomplete: boolean;
}

export interface HomeDriver {
  /** Opens Home for the current month, or at a bookmarked address. */
  open(query?: Record<string, string>): Promise<void>;
  /** The month on screen as `YYYY-MM`. */
  month(): Promise<string>;
  previousMonth(): Promise<void>;
  /** Shows one person's money, by the label shown, for example `Everyone`. */
  showOwner(owner: string): Promise<void>;

  figures(): Promise<HomeFigures>;
  /** Spending compared with the previous month, up to the same day; positive is more. */
  comparedWithLastMonth(): Promise<number | null>;
  /** The largest categories, net of refunds. */
  topCategories(): Promise<{ category: string; amount: number }[]>;
  recentTransactions(): Promise<{ description: string; amount: number }[]>;
  attention(): Promise<HomeAttention>;
  /** Spending so far on the day of the month, as read from the month's chart. */
  spendingByDay(day: number): Promise<number>;

  /** Monthly budgets together, or `null` when hidden or unavailable. */
  budgetPace(): Promise<{ percent: number; planned: number; remaining: number } | null>;
  openBudgets(): Promise<void>;

  openFigure(figure: keyof HomeFigures): Promise<void>;
  openCategory(category: string): Promise<void>;
  openRecentTransaction(description: string): Promise<void>;
  /** Goes to where the matter can be settled. */
  resolve(matter: 'review' | 'budgets' | 'staleAccounts' | 'sinceLastVisit'): Promise<void>;
  /** Goes straight to reviewing one of the transactions Home lists. */
  reviewTransaction(description: string): Promise<void>;

  /** Whether Home says that some of its data did not load. */
  failedToLoad(): Promise<boolean>;
  retryLoading(): Promise<void>;

  /** Whether Home invites a new household to add its first account. */
  asksForFirstAccount(): Promise<boolean>;
  addFirstAccount(): Promise<void>;
}
