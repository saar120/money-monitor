export type Destination =
  | 'home'
  | 'activity'
  | 'explore'
  | 'advisor'
  | 'review'
  | 'budgets'
  | 'subscriptions'
  | 'net-worth'
  | 'accounts'
  | 'categories'
  | 'alerts'
  | 'sync'
  | 'settings';

/** What surrounds every page. */
export interface ShellDriver {
  /** Opens a URL inside the app, as from a bookmark or a link. */
  visit(path: string): Promise<void>;
  /** The current address inside the app. */
  location(): URL;
  /** Uses the app's own navigation. */
  goTo(destination: Destination): Promise<void>;
  /** The destination marked as current in the navigation, if any. */
  currentDestination(): Promise<Destination | null>;
  back(): Promise<void>;
  reload(): Promise<void>;
  /** The title of the page being shown. */
  title(): Promise<string>;
  /** Presses keys as named by Playwright, for example `Tab` or `Meta+1`. */
  press(...keys: string[]): Promise<void>;
  /** Types text into the currently focused control. */
  type(text: string): Promise<void>;
  /** The name a screen reader announces for the focused control. */
  focused(): Promise<string>;
  /** Whether focus is currently inside an open dialog. */
  focusInDialog(): Promise<boolean>;
  /** What a screen reader says for each link in the navigation, its live sign included. */
  navigationNames(): Promise<string[]>;
  /** The count shown on the Review navigation link, or `0` when absent. */
  reviewBadge(): Promise<number>;
  /** Visible buttons, links and fields without a name a screen reader can say. */
  unnamedControls(): Promise<string[]>;
  /** Whether the current page is still loading its content. */
  busy(): Promise<boolean>;
  /** Whether content is wider than the window. */
  overflows(): Promise<boolean>;
  direction(): Promise<'ltr' | 'rtl'>;
  theme(): Promise<'light' | 'dark'>;
}
