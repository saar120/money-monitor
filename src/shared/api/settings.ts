export interface SettingsResponse {
  /** A new install that has not finished the first-run setup. */
  needsSetup: boolean;
  isElectron: boolean;
  /** Saved values by name. Secrets arrive masked. */
  settings: Record<string, string | number | boolean>;
  dataDir: string;
  oauth: { anthropic: boolean; 'openai-codex': boolean };
  demoMode: boolean;
}
