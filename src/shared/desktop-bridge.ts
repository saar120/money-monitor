/**
 * Contract of `window.electronAPI`: implemented by `electron/preload.cts`, called by the web UI.
 * Types only, because the sandboxed CommonJS preload cannot load other modules at runtime.
 */

export type Unsubscribe = () => void;

// ── Appearance ──────────────────────────────────────────────────────────────

export type ThemeChoice = 'system' | 'light' | 'dark';
export type LanguageChoice = 'system' | 'en' | 'he';

export interface Appearance {
  theme: ThemeChoice;
  /** The resolved scheme: `system` is already applied. */
  dark: boolean;
  /** System accent colour as `#rrggbb`. */
  accent: string;
  /** The saved choice. For `system`, the page follows `navigator.language`. */
  language: LanguageChoice;
}

// ── Commands (menu, keyboard shortcuts, notification clicks) ─────────────────

/** Sidebar order. The position is the shortcut: Cmd/Ctrl+1 opens Home, up to 9 for Accounts. */
export const APP_DESTINATIONS = [
  'home',
  'activity',
  'review',
  'explore',
  'advisor',
  'budgets',
  'subscriptions',
  'net-worth',
  'accounts',
] as const;

export type AppDestination = (typeof APP_DESTINATIONS)[number];

export type AppCommand =
  'settings' | 'back' | 'forward' | 'find' | 'sync-accounts' | `go:${AppDestination}`;

// ── Native menus and notifications ──────────────────────────────────────────

export type ContextMenuItem =
  | { type: 'separator' }
  | { type?: 'item'; id: string; label: string; enabled?: boolean; checked?: boolean };

export interface DesktopNotification {
  title: string;
  body: string;
  /** Sent through `onCommand` when the user clicks the notification. */
  command?: AppCommand;
}

// ── Updates ─────────────────────────────────────────────────────────────────

export type UpdateSnapshot = { operationId: number; revision: number } & (
  | { status: 'idle' | 'checking' | 'up-to-date' | 'unavailable' }
  | { status: 'available'; version: string }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string; warning?: string }
  | { status: 'error'; error: string }
);

// ── Mobile access ───────────────────────────────────────────────────────────

export type MobileAccessStatus =
  | 'stopped'
  | 'disabled'
  | 'running'
  | 'notInstalled'
  | 'loggedOut'
  | 'permissionRequired'
  | 'conflict'
  | 'failed';

export type MobileAccessControlError =
  | 'invalid_request'
  | 'settings_write_failed'
  | 'pairing_unavailable'
  | 'pairing_operation_failed'
  | 'device_operation_failed';

export interface MobileAccessPublicDevice {
  id: string;
  name: string;
  capabilities: string[];
  protocolVersion: number;
  tokenVersion: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface MobileAccessControlSnapshot {
  enabled: boolean;
  transport: {
    status: MobileAccessStatus;
    diagnostic: string;
    publicUrl?: string;
  };
  pairingAvailable: boolean;
  pendingRequests: Array<{
    pairingId: string;
    status: string;
    deviceName?: string;
    createdAt: string;
    expiresAt: string;
  }>;
  devices: MobileAccessPublicDevice[];
  lastActionError?: MobileAccessControlError;
}

export type MobileAccessPairingCreationResult =
  | { status: 'created'; encodedPayload: string; expiresAt: string }
  | { status: 'unavailable'; reason: MobileAccessControlError };

export type MobileAccessPairingActionResult =
  { status: string } | { status: 'operation_failed'; reason: MobileAccessControlError };

// ── The bridge ──────────────────────────────────────────────────────────────

export interface DesktopBridge {
  /** Node's `process.platform`: `darwin`, `win32` or `linux`. */
  readonly platform: string;
  getAppVersion(): string;
  getAuthToken(): string;
  getDataPath(): string;

  /** Synchronous and current from the first script on the page. */
  getAppearance(): Appearance;
  onAppearanceChange(callback: (appearance: Appearance) => void): Unsubscribe;
  /** Applies and remembers the choice (`APP_THEME`). */
  setTheme(theme: ThemeChoice): Promise<void>;
  /** Relabels the native menus and remembers the choice (`APP_LANGUAGE`). */
  setLanguage(language: LanguageChoice): Promise<void>;

  onCommand(callback: (command: AppCommand) => void): Unsubscribe;
  /** The `settings` command alone, for the Vue UI. */
  onOpenSettings(callback: () => void): Unsubscribe;

  /**
   * Resolves to the chosen id, or null when dismissed. Opens at the pointer unless `position`
   * (CSS pixels in the viewport) is given, which keyboard and button triggers need.
   */
  showContextMenu(
    items: ContextMenuItem[],
    position?: { x: number; y: number },
  ): Promise<string | null>;
  notify(notification: DesktopNotification): Promise<void>;

  checkForUpdates(): Promise<UpdateSnapshot>;
  getUpdateState(): Promise<UpdateSnapshot>;
  installUpdate(): Promise<void>;
  getAutoUpdateEnabled(): Promise<boolean>;
  setAutoUpdateEnabled(enabled: boolean): Promise<{ success: boolean }>;
  onUpdateStatus(callback: (status: UpdateSnapshot) => void): Unsubscribe;

  getMobileAccessState(): Promise<MobileAccessControlSnapshot>;
  setMobileAccessEnabled(enabled: boolean): Promise<MobileAccessControlSnapshot>;
  retryMobileAccess(): Promise<MobileAccessControlSnapshot>;
  createMobilePairing(replacementDeviceId?: string): Promise<MobileAccessPairingCreationResult>;
  approveMobilePairing(pairingId: string): Promise<MobileAccessPairingActionResult>;
  rejectMobilePairing(pairingId: string): Promise<MobileAccessPairingActionResult>;
  revokeMobileDevice(deviceId: string): Promise<MobileAccessControlSnapshot>;
}
