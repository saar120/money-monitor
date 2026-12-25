export interface AlertSettings {
  /** Without it, nothing below is sent. */
  enabled: boolean;
  /** Shekels from which a single charge is worth a message. */
  largeCharge: string;
  /** Percent by which spending has to change. */
  unusualChange: string;
  syncErrors: boolean;
  /** The day of the month for the monthly summary, or `null` when it is off. */
  summaryDay: string | null;
}

export interface AlertsDriver {
  open(): Promise<void>;
  /** Whether the page says that it could not load. */
  failedToLoad(): Promise<boolean>;
  retryLoading(): Promise<void>;

  /** What the form holds, or `null` when it is not on screen. */
  settings(): Promise<AlertSettings | null>;
  /** Changes only the given settings; nothing is kept before `save`. */
  change(changes: Partial<AlertSettings>): Promise<void>;
  /** Whether everything below the main switch can be changed. */
  canChangeDetails(): Promise<boolean>;
  save(): Promise<void>;
  /** Goes back to the settings of a new install, at once. */
  restoreDefaults(): Promise<void>;
  /** Sends a message to everyone who uses the Telegram bot. */
  sendTest(): Promise<void>;
  /** The outcome shown for the last of these three. */
  outcome(): Promise<'done' | 'failed' | 'none'>;
  /** Why it failed, in the app's words. */
  error(): Promise<string | null>;
}
