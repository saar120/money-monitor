export type LanguageChoice = 'system' | 'en' | 'he';
export type AppearanceChoice = 'system' | 'light' | 'dark';

/** Settings that are saved together, with choices as the English app names them. */
export interface AppSettings {
  refreshSchedule:
    | 'Every day at 06:00'
    | 'Every day at 18:00'
    | 'Twice daily, at 06:00 and 18:00'
    | 'Custom schedule';
  /** The same schedule as a cron expression. */
  customSchedule: string;
  historyMonths: number;
  detailedCardCategories: boolean;
  aiProvider: 'Anthropic' | 'OpenAI' | 'ChatGPT Plus/Pro' | 'OpenCode Go' | 'Google Gemini';
  aiModel: string;
  /** `null` when the chosen model does not support thinking levels. */
  thinking: 'Off' | 'Minimal' | 'Low' | 'Medium' | 'High' | 'Extra high' | 'Maximum' | null;
  /** Who looks at new transactions that the offline directory does not know. */
  unknownMerchants: 'Review locally' | 'AI model' | 'TypeSafe';
  /** Tool rounds per reply, 1 to 20. */
  advisorSteps: number;
  telegramUsers: string;
}

export type SecretName = 'Anthropic key' | 'OpenAI key' | 'Telegram bot token' | 'Master key';

export interface HouseholdMember {
  name: string;
  active: boolean;
}

/** Decides who a purchase belongs to. What is left out matches everything. */
export interface OwnershipRule {
  name: string;
  descriptionContains?: string;
  category?: string;
  owner: string;
}

export interface UpdateStatus {
  installed: string;
  state:
    | 'none'
    | 'checking'
    | 'available'
    | 'downloading'
    | 'ready'
    | 'up to date'
    | 'failed'
    | 'unavailable';
  /** The version found, where the app names it. */
  version: string | null;
  percent: number | null;
}

export interface MobileAccess {
  enabled: boolean;
  /** What the app says about the private connection. */
  connection: string;
  /** Phones waiting for approval. */
  requests: string[];
  devices: { name: string; revoked: boolean }[];
}

export interface SettingsDriver {
  open(): Promise<void>;
  /** The error shown instead of the settings, if any. */
  loadError(): Promise<string | null>;
  retryLoading(): Promise<void>;

  /** Language and appearance apply at once. */
  setLanguage(choice: LanguageChoice): Promise<void>;
  language(): Promise<LanguageChoice>;
  setAppearance(choice: AppearanceChoice): Promise<void>;
  appearance(): Promise<AppearanceChoice>;
  /** Whether the app is drawn dark now, on any page. */
  isDark(): Promise<boolean>;

  settings(): Promise<AppSettings>;
  /** Changes the form; nothing is kept before `save`. */
  change(changes: Partial<AppSettings>): Promise<void>;
  enterSecret(name: SecretName, value: string): Promise<void>;
  /** What the app reveals about a saved secret, for example `****-key` or `Not set`. */
  secretHint(name: SecretName): Promise<string>;
  /** How the app would sign in to the AI provider, for example `API Key` or `Not set`. */
  aiSignIn(): Promise<string>;
  save(): Promise<void>;
  saveState(): Promise<'saved' | 'failed' | 'none'>;

  members(): Promise<HouseholdMember[]>;
  addMember(name: string): Promise<void>;
  renameMember(name: string, newName: string): Promise<void>;
  removeMember(name: string): Promise<void>;
  /** Names of the rules that are switched on, in the order they are tried. */
  activeRules(): Promise<string[]>;
  addRule(rule: OwnershipRule): Promise<void>;
  setRuleActive(name: string, active: boolean): Promise<void>;
  deleteRule(name: string): Promise<void>;
  /** Decides the owner again for everything that was not set by hand. */
  applyRules(): Promise<void>;
  /** How many transactions the last `applyRules` looked at. */
  rulesApplied(): Promise<number | null>;

  /** Whether the app says that it shows sample data, on any page. */
  showsSampleData(): Promise<boolean>;
  setSampleData(on: boolean): Promise<void>;
  /** Leaves sample data from the notice, on any page. */
  leaveSampleData(): Promise<void>;

  updates(): Promise<UpdateStatus>;
  checkForUpdates(): Promise<void>;
  /** Installs a `ready` update and restarts. */
  installUpdate(): Promise<void>;
  automaticUpdates(): Promise<boolean>;
  setAutomaticUpdates(on: boolean): Promise<void>;

  mobileAccess(): Promise<MobileAccess>;
  setMobileAccess(on: boolean): Promise<void>;
  /** Tries the private connection again. */
  retryMobileAccess(): Promise<void>;
  /** Shows a new code for a phone to scan. */
  showPairingCode(): Promise<void>;
  /** Whether a code is on screen. */
  pairingCodeShown(): Promise<boolean>;
  approvePhone(name: string): Promise<void>;
  rejectPhone(name: string): Promise<void>;
  /** Ends a phone's access and confirms it. */
  revokePhone(name: string): Promise<void>;
}
