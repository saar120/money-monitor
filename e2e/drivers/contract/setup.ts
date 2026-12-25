export interface SetupDriver {
  /** Whether the app asks to be set up before anything else. */
  isOpen(): Promise<boolean>;
  /** The step being shown, counted from 1. */
  step(): Promise<number>;
  setLanguage(language: 'en' | 'he'): Promise<void>;
  next(): Promise<void>;
  back(): Promise<void>;
  /** Ends setup, either by connecting a first account or by leaving that for later. */
  finish(how: 'add account' | 'later'): Promise<void>;
  /** Why setup could not be finished, if it failed. */
  error(): Promise<string | null>;
  /** Whether the app asks for the details of an account to connect. */
  asksForAccount(): Promise<boolean>;
}
