/** One charge on the calendar, past or expected. */
export interface CalendarCharge {
  name: string;
  amount: number;
  date: string;
  /** Whether it was charged already; otherwise it is only expected. */
  charged: boolean;
}

export interface SubscriptionPayment {
  name: string;
  usualAmount: number;
  perYear: number;
  /** The charges the pattern was found in, newest first. */
  charges: number[];
}

export interface SubscriptionsDriver {
  open(): Promise<void>;
  /** What all accepted subscriptions cost in shekels, or `null` when there are none. */
  estimate(): Promise<{ monthly: number; yearly: number } | null>;
  /** The names in each list. */
  accepted(): Promise<string[]>;
  suggested(): Promise<string[]>;
  rejected(): Promise<string[]>;
  /** Whether the page says that it could not load. */
  failedToLoad(): Promise<boolean>;
  retryLoading(): Promise<void>;

  /** The month on the calendar as `YYYY-MM`. */
  month(): Promise<string>;
  nextMonth(): Promise<void>;
  previousMonth(): Promise<void>;
  /** The directions the calendar can still go in. */
  canTurn(): Promise<{ back: boolean; forward: boolean }>;
  /** What is still due this month, is due in a later month, or was charged in an earlier one. */
  monthTotal(): Promise<number>;
  /** The charges of the month, or of the selected day; expected ones first. */
  charges(): Promise<CalendarCharge[]>;
  /** Shows only the charges of this day; the same day again shows the whole month. */
  selectDay(date: string): Promise<void>;

  /** Opens a payment from the calendar's list. */
  openCharge(name: string): Promise<void>;
  /** Opens a payment from the list it is in, accepted or suggested. */
  openPayment(name: string): Promise<void>;
  /** The payment whose details are open, if any. */
  payment(): Promise<SubscriptionPayment | null>;
  /** Follows the newest charge of the open payment to its transaction. */
  openNewestTransaction(): Promise<void>;
  closePayment(): Promise<void>;

  accept(name: string): Promise<void>;
  /** Says that a suggested or accepted payment is not a subscription. */
  reject(name: string): Promise<void>;
  /** Takes back a rejection. */
  undoReject(name: string): Promise<void>;
  /** Why the last decision was not saved, if so. */
  decisionError(): Promise<string | null>;
  retryDecision(): Promise<void>;
}
