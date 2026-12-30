/** What Home asks the user to look at. */
export interface HomeAttention {
  /** Transactions waiting for review. */
  toReview: number;
  /** Names of budgets close to or over their limit. */
  budgets: string[];
  /** How many accounts have not been synced for too long. */
  staleAccounts: number;
  /** What was added since Home was last opened. */
  /** `spent` is `null` where Home shows only the count. */
  sinceLastVisit: { transactions: number; spent: number | null } | null;
  /** Home could not check everything, so an empty list does not mean all is well. */
  incomplete: boolean;
}

export interface HomeDriver {
  pointAtDay(day: number, pace?: boolean): Promise<void>;
  chooseDay(day: number, keyboard?: boolean): Promise<void>;
  showCalendar(): Promise<void>;
  boardView(): Promise<string>;
  showPace(): Promise<void>;
  startRewind(): Promise<void>;
  rewindDay(): Promise<number | null>;
  rewindMotion(): Promise<string[]>;
  dragToDay(day: number, days: number): Promise<void>;
  viaShortcuts(): Promise<void>;
  rewindFocus(): Promise<boolean>;
  searchWithSpace(): Promise<string>;

  /** Opens Home for the current month, or at a bookmarked address. */
  open(query?: Record<string, string>): Promise<void>;
  /** The month on screen as `YYYY-MM`. */
  month(): Promise<string>;
  previousMonth(): Promise<void>;
  /** Shows one person's money, by the label shown, for example `Everyone`. */
  showOwner(owner: string): Promise<void>;

  /** The largest categories, net of refunds. */
  topCategories(): Promise<{ category: string; amount: number }[]>;
  recentTransactions(): Promise<{ description: string; amount: number }[]>;
  attention(): Promise<HomeAttention>;
  cashByDay(day: number): Promise<number>;
  openPosted(kind: 'Credits' | 'Debits'): Promise<void>;
  freeCash(): Promise<number | null>;
  openSavings(): Promise<void>;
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
