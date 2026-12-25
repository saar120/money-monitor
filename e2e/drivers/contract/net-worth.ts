export type AssetType =
  'Brokerage' | 'Pension' | 'Keren Hishtalmut' | 'Crypto' | 'Fund' | 'Real Estate';

export interface NewAsset {
  name: string;
  type: AssetType;
  /** `ILS` when left out. */
  currency?: string;
  institution?: string;
  /** What a property is worth today, in its own currency. */
  value?: number;
  /** What a property cost, in shekels. */
  purchasePrice?: number;
}

export interface NewLiability {
  name: string;
  type: 'Loan' | 'Mortgage' | 'Credit Line' | 'Other';
  currency?: string;
  originalAmount: number;
  balance: number;
}

/** One asset on its own page. Amounts are in shekels; `null` means the app does not know. */
export interface AssetDetails {
  name: string;
  value: number;
  invested: number | null;
  /** Gain or loss, including rent. */
  return: number | null;
  /** Only for a property. */
  rent?: number;
}

export interface Holding {
  name: string;
  quantity: number;
  value: number;
  /** The currency the value is shown in. */
  currency: string;
}

export interface NewHolding {
  name: string;
  /** Only for brokerage holdings; coins are always crypto. */
  type?: 'Stock' | 'ETF' | 'Cash' | 'Fund Units' | 'Crypto' | 'Balance';
  currency: string;
  quantity: number;
  costBasis?: number;
  lastPrice?: number;
  notes?: string;
}

export interface NewMovement {
  type: 'buy' | 'sell' | 'deposit' | 'withdrawal' | 'dividend';
  holding: string;
  quantity: number;
  pricePerUnit?: number;
  /** What it cost in shekels, for an asset in another currency. */
  paidInShekels?: number;
}

export interface NetWorthDriver {
  open(): Promise<void>;
  /** The headline figures in shekels. */
  summary(): Promise<{ total: number; liquid: number }>;
  /** Everything the total is made of, in shekels. */
  bankBalances(): Promise<{ name: string; balance: number }[]>;
  assets(): Promise<{ name: string; value: number }[]>;
  liabilities(): Promise<{ name: string; balance: number; paidOffPercent: number }[]>;
  /** How the money is split between kinds of assets. */
  allocation(): Promise<{ type: string; value: number }[]>;
  showTrend(view: { months: 3 | 6 | 12; liquid: boolean }): Promise<void>;
  /** The newest point of the trend, in shekels. */
  newestTrendValue(): Promise<number>;
  /** Whether the page says that it could not load. */
  failedToLoad(): Promise<boolean>;
  retryLoading(): Promise<void>;

  addAsset(asset: NewAsset): Promise<void>;
  deleteAsset(name: string): Promise<void>;
  addLiability(liability: NewLiability): Promise<void>;
  setLiabilityBalance(name: string, balance: number): Promise<void>;
  deleteLiability(name: string): Promise<void>;
  /** Why the form that is open could not be saved, if so. */
  formError(): Promise<string | null>;
  /** Saves the open form again under another name. */
  renameAndSave(name: string): Promise<void>;

  openAsset(name: string): Promise<void>;
  /** The asset whose page is open. */
  asset(): Promise<AssetDetails>;
  /** Sets what the asset is worth now, in its own currency. */
  updateValue(value: number, contribution?: number): Promise<void>;
  /** The newest point of the asset's value over time, in shekels. */
  newestHistoryValue(): Promise<number>;
  contributions(): Promise<{ date: string; amount: number }[]>;
  recordRent(rent: { amount: number; date: string; note?: string }): Promise<void>;
  /** Shows a foreign asset in shekels or in its own currency. */
  showInShekels(inShekels: boolean): Promise<void>;

  holdings(): Promise<Holding[]>;
  /** Adds a holding to a brokerage or a coin to a crypto wallet. */
  addHolding(holding: NewHolding): Promise<void>;
  /** Edits quantities and prices together and saves them. */
  updateHoldings(changes: Record<string, { quantity?: number; price?: number }>): Promise<void>;
  /** Why the edited holdings are not saved yet, if so. */
  holdingsError(): Promise<string | null>;
  retryHoldings(): Promise<void>;
  /** Why a change on the asset page could not be saved, if so. */
  assetError(): Promise<string | null>;
  /** Closes an open form dialog on the asset page. */
  closeDialog(): Promise<void>;

  recordMovement(movement: NewMovement): Promise<void>;
  /** Opens the movement form and fills it in without saving. */
  startMovement(movement: NewMovement): Promise<void>;
  /** Available quantity warned about when the open movement asks to sell more than owned, or `null`. */
  availableQuantityWarning(): Promise<number | null>;
  /** Submits the open movement form. */
  submitMovement(): Promise<void>;
  /** Newest first. */
  movements(): Promise<{ type: string; holding: string; quantity: number }[]>;
  deleteNewestMovement(): Promise<void>;
}
