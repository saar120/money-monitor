export interface CategoryRow {
  name: string;
  /** Empty when the category has none. */
  rules: string;
  owner: string;
  /** Whether the list marks it as left out of reports. */
  included: boolean;
}

export interface CategoryForm {
  name: string;
  /** The lasting short name that transactions refer to; only a new category can choose it. */
  identifier: string;
  owner: string;
  /** `null` for a new category, which always starts out included. */
  included: boolean | null;
  /** As `#rrggbb`. */
  color: string;
  rules: string;
}

export interface CategoriesDriver {
  open(): Promise<void>;
  rows(): Promise<CategoryRow[]>;
  /** Whether the page says that it could not load. */
  failedToLoad(): Promise<boolean>;
  retryLoading(): Promise<void>;

  startNew(): Promise<void>;
  /** Opens a category for editing. */
  select(name: string): Promise<void>;
  /** Changes only the given fields; nothing is kept before `save`. */
  fill(changes: Partial<CategoryForm>): Promise<void>;
  /** What the open editor holds, or `null` when it is closed. */
  form(): Promise<CategoryForm | null>;
  canSave(): Promise<boolean>;
  save(): Promise<void>;
  /** Why the last save did not work, if so. */
  saveError(): Promise<string | null>;
  /** Deletes a category and confirms it. */
  remove(name: string): Promise<void>;

  /** Lets the app choose the categories again between two dates, both included. */
  recategorize(from: string, to: string): Promise<void>;
  /** How many transactions the last `recategorize` changed. */
  recategorized(): Promise<number | null>;
}
