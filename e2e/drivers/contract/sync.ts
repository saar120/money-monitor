export type SyncState = 'running' | 'completed' | 'failed' | 'cancelled';

export type AccountProgress =
  'waiting' | 'syncing' | 'needs code' | 'needs sign-in' | 'done' | 'failed';

export interface SyncSession {
  startedBy: 'Manual' | 'Single account' | 'Scheduled';
  state: SyncState;
  accounts: string[];
  succeeded: number;
  failed: number;
  found: number;
  added: number;
}

export interface SyncDriver {
  open(): Promise<void>;
  /** The accounts that can be synced from here. */
  accounts(): Promise<{ name: string; synced: boolean }[]>;
  /** Whether starting a sync is currently allowed on this page. */
  canSync(): Promise<boolean>;
  syncAll(): Promise<void>;
  syncAccount(name: string): Promise<void>;
  /** Why the last sync could not start or stop, if so. */
  error(): Promise<string | null>;

  /** The running or last finished sync, as shown on any page. */
  state(): Promise<SyncState | null>;
  /** How far each account of the running sync is. */
  progress(): Promise<Record<string, AccountProgress>>;
  /** What the last finished sync brought in, including any categorization failure. */
  result(): Promise<{
    found: number;
    added: number;
    categorized: number;
    categorizationError: string | null;
  }>;
  /** Hides the outcome of the last sync, on any page. */
  dismissResult(): Promise<void>;
  /** Stops the running sync, on any page. */
  cancel(): Promise<void>;

  /** Past syncs, newest first. */
  history(): Promise<SyncSession[]>;
  /** What the newest sync did for each account; `error` says why it failed. */
  newestDetails(): Promise<{ account: string; error: string | null }[]>;

  /** The account whose bank sent a one-time code, while the app asks for it on any page. */
  codeRequest(): Promise<string | null>;
  enterCode(code: string): Promise<void>;
  /** The account to sign in to by hand in the bank's own window, while the app waits for it. */
  signInRequest(): Promise<string | null>;
  /** Says that signing in by hand is done. */
  confirmSignIn(): Promise<void>;
}
