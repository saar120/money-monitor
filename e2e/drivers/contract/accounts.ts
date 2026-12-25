export interface AccountRow {
  name: string;
  owner: string;
  synced: boolean;
  /** `null` for cards and for banks that were never synced. */
  balance: number | null;
}

/** What a bank may ask for at sign-in; each one uses its own few. */
export interface SignInDetails {
  username?: string;
  password?: string;
  idNumber?: string;
  cardDigits?: string;
  email?: string;
  phone?: string;
}

export interface NewAccount {
  bank: 'Bank Leumi' | 'Isracard' | 'One Zero';
  name: string;
  owner: string;
  signIn: SignInDetails;
}

export interface AccountChanges {
  name?: string;
  owner?: string;
  active?: boolean;
  /** Leaves the account out of scheduled syncs and Sync all. */
  manualSyncOnly?: boolean;
  /** Only for accounts with `manualSyncOnly`. */
  alertAfterDays?: number;
}

export interface StatementPreview {
  added: number;
  linked: number;
  alreadyImported: number;
  needsReview: number;
  /** Why rows cannot be imported. */
  problems: string[];
  canImport: boolean;
}

export interface AccountsDriver {
  open(): Promise<void>;
  accounts(): Promise<AccountRow[]>;
  /** Fills in the form for a new account and saves it. */
  add(account: NewAccount): Promise<void>;

  openAccount(name: string): Promise<void>;
  /** The account whose details are open, if any. */
  details(): Promise<Required<AccountChanges> | null>;
  /** Changes the open account and saves. */
  edit(changes: AccountChanges): Promise<void>;
  /** Saves again after a failure. */
  retrySave(): Promise<void>;
  /** The error shown for the open account or for the list, if any. */
  error(): Promise<string | null>;
  /** Replaces the sign-in details of the open account. */
  updateSignIn(details: SignInDetails): Promise<void>;
  /** Starts a sync of the open account; `app.sync` follows it. */
  sync(): Promise<void>;
  /** Deletes the open account with its transactions. */
  delete(): Promise<void>;

  /** Picks a bank statement for the open One Zero account, before anything is saved. */
  chooseStatement(file: { name: string; content: Buffer }): Promise<void>;
  /** What importing the chosen statement would do, once it was checked. */
  statement(): Promise<StatementPreview | null>;
  /** Why the chosen file was refused, if it was. */
  statementError(): Promise<string | null>;
  /** Whether the statement import dialog is open and its controls are enabled. */
  statementControls(): Promise<{
    open: boolean;
    canImport: boolean;
    canCancel: boolean;
    canChooseFile: boolean;
  }>;
  importStatement(): Promise<void>;
}
