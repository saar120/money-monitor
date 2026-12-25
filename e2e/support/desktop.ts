import type { Page } from '@playwright/test';
import type {
  AppCommand,
  Appearance,
  DesktopBridge,
  LanguageChoice,
  MobileAccessControlSnapshot,
  ThemeChoice,
  UpdateSnapshot,
} from '../../src/shared/desktop-bridge.ts';

/** What the simulated desktop shell reports. Tailscale and the update server are never contacted. */
export interface DesktopOptions {
  platform: 'darwin' | 'win32';
  /** The update the next check finds, if any. `reportUpdate` then moves it along. */
  update?: string;
  /** The first check for updates fails with this message; later ones work. */
  failedUpdateCheck?: string;
  /** Tailscale is not there when mobile access is turned on, but is by the next try. */
  tailscaleMissing?: boolean;
}

type UpdateProgress =
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'error'; error: string };

/** Things that happen to the desktop shell without the user touching the app. */
interface DesktopEvents {
  reportUpdate(state: UpdateProgress): void;
  requestPairing(deviceName: string): void;
  sendCommand(command: AppCommand): void;
  installed: boolean;
}

/** The shell downloads updates in the background and tells the app how far it is. */
export function reportUpdate(page: Page, state: UpdateProgress): Promise<void> {
  return page.evaluate(
    (progress) => (globalThis as unknown as { e2e: DesktopEvents }).e2e.reportUpdate(progress),
    state,
  );
}

/** Whether the app asked the shell to install the update and restart. */
export function installedUpdate(page: Page): Promise<boolean> {
  return page.evaluate(() => (globalThis as unknown as { e2e: DesktopEvents }).e2e.installed);
}

/** A phone scanned the pairing code and asks to join. */
export function scanPairingCode(page: Page, deviceName: string): Promise<void> {
  return page.evaluate(
    (name) => (globalThis as unknown as { e2e: DesktopEvents }).e2e.requestPairing(name),
    deviceName,
  );
}

/** Sends a desktop menu command to the page, such as `settings` (`Cmd/Ctrl+,`). */
export function sendDesktopCommand(page: Page, command: AppCommand): Promise<void> {
  return page.evaluate(
    (name) => (globalThis as unknown as { e2e: DesktopEvents }).e2e.sendCommand(name),
    command,
  );
}

/**
 * Installs a simulated `window.electronAPI`. Serialized into the page by Playwright, so it must not
 * refer to anything outside itself. The real bridge is covered by the Electron shell smoke test.
 */
export function installDesktopBridge(options: DesktopOptions): void {
  const { platform, update } = options;
  const inFiveMinutes = () => new Date(Date.now() + 300_000).toISOString();
  let { failedUpdateCheck, tailscaleMissing } = options;
  let onUpdate: ((status: UpdateSnapshot) => void) | undefined;
  const openSettingsListeners = new Set<() => void>();
  const commandListeners = new Set<(command: AppCommand) => void>();
  const appearanceListeners = new Set<(appearance: Appearance) => void>();
  const resolveDark = (theme: ThemeChoice) =>
    theme === 'system'
      ? (globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)
      : theme === 'dark';
  const storedTheme = localStorage.getItem('money-monitor-theme');
  const storedLanguage = localStorage.getItem('money-monitor-language');
  const initialTheme: ThemeChoice =
    storedTheme === 'system' || storedTheme === 'light' || storedTheme === 'dark'
      ? storedTheme
      : 'light';
  const initialLanguage: LanguageChoice =
    storedLanguage === 'system' || storedLanguage === 'en' || storedLanguage === 'he'
      ? storedLanguage
      : 'en';
  const appearance: Appearance = {
    theme: initialTheme,
    dark: resolveDark(initialTheme),
    accent: '#0a84ff',
    language: initialLanguage,
  };
  const notifyAppearance = () => {
    const snapshot = { ...appearance };
    for (const listener of appearanceListeners) listener(snapshot);
  };
  let revision = 0;
  let updateState: UpdateSnapshot = { status: 'idle', operationId: 0, revision };
  let autoUpdate = true;
  let mobile: MobileAccessControlSnapshot = {
    enabled: false,
    transport: { status: 'stopped', diagnostic: 'disabled' },
    pairingAvailable: false,
    pendingRequests: [],
    devices: [device('device-1', 'Old iPhone')],
  };

  function device(id: string, name: string) {
    return {
      id,
      name,
      capabilities: ['mobile.read'],
      protocolVersion: 1,
      tokenVersion: 1,
      createdAt: new Date().toISOString(),
      lastUsedAt: null as string | null,
      revokedAt: null as string | null,
    };
  }
  const publish = (
    state:
      | { status: 'idle' | 'checking' | 'up-to-date' | 'unavailable' }
      | { status: 'available'; version: string }
      | { status: 'downloading'; version: string; percent: number }
      | { status: 'ready'; version: string; warning?: string }
      | { status: 'error'; error: string },
  ): UpdateSnapshot => {
    updateState = { ...state, operationId: 1, revision: ++revision };
    onUpdate?.(updateState);
    return updateState;
  };
  function connect(): MobileAccessControlSnapshot {
    const ready = mobile.enabled && !tailscaleMissing;
    mobile = {
      ...mobile,
      pairingAvailable: ready,
      transport: ready
        ? { status: 'running', diagnostic: 'ready', publicUrl: 'https://mac.example.invalid' }
        : mobile.enabled
          ? { status: 'notInstalled', diagnostic: 'tailscaleNotInstalled' }
          : { status: 'stopped', diagnostic: 'disabled' },
    };
    return mobile;
  }
  function settle(pairingId: string) {
    const request = mobile.pendingRequests.find((item) => item.pairingId === pairingId);
    mobile = {
      ...mobile,
      pendingRequests: mobile.pendingRequests.filter((item) => item !== request),
    };
    return request;
  }

  const e2e: DesktopEvents = {
    reportUpdate: (state) => void publish(state),
    requestPairing: (deviceName) => {
      const request = {
        pairingId: `pairing-${mobile.devices.length}`,
        status: 'pending_approval',
        deviceName,
        createdAt: new Date().toISOString(),
        expiresAt: inFiveMinutes(),
      };
      mobile = { ...mobile, pendingRequests: [request] };
    },
    sendCommand: (command) => {
      for (const listener of commandListeners) listener(command);
      if (command === 'settings') for (const listener of openSettingsListeners) listener();
    },
    installed: false,
  };

  const electronAPI: DesktopBridge = {
    platform,
    getAuthToken: () => '',
    getAppVersion: () => '9.9.9-e2e',
    getDataPath: () => '/e2e/data',
    getAppearance: () => ({ ...appearance }),
    onAppearanceChange: (listener) => {
      appearanceListeners.add(listener);
      return () => {
        appearanceListeners.delete(listener);
      };
    },
    setTheme: async (theme) => {
      appearance.theme = theme;
      appearance.dark = resolveDark(theme);
      notifyAppearance();
    },
    setLanguage: async (language) => {
      appearance.language = language;
      notifyAppearance();
    },
    onCommand: (listener) => {
      commandListeners.add(listener);
      return () => {
        commandListeners.delete(listener);
      };
    },
    onOpenSettings: (listener) => {
      openSettingsListeners.add(listener);
      return () => {
        openSettingsListeners.delete(listener);
      };
    },
    showContextMenu: async () => null,
    notify: async () => {},
    getAutoUpdateEnabled: async () => autoUpdate,
    setAutoUpdateEnabled: async (enabled) => {
      autoUpdate = enabled;
      return { success: true };
    },
    getUpdateState: async () => updateState,
    onUpdateStatus: (listener) => {
      onUpdate = listener;
      return () => {
        onUpdate = undefined;
      };
    },
    checkForUpdates: async () => {
      if (failedUpdateCheck) {
        const error = failedUpdateCheck;
        failedUpdateCheck = undefined;
        publish({ status: 'error', error });
        throw new Error(error);
      }
      return publish(update ? { status: 'available', version: update } : { status: 'up-to-date' });
    },
    installUpdate: async () => {
      e2e.installed = true;
    },
    getMobileAccessState: async () => mobile,
    setMobileAccessEnabled: async (enabled) => {
      mobile = { ...mobile, enabled };
      return connect();
    },
    retryMobileAccess: async () => {
      tailscaleMissing = false;
      return connect();
    },
    createMobilePairing: async () => ({
      status: 'created',
      encodedPayload: 'e2e-pairing',
      expiresAt: inFiveMinutes(),
    }),
    approveMobilePairing: async (id) => {
      const request = settle(id);
      if (request)
        mobile = {
          ...mobile,
          devices: [
            ...mobile.devices,
            device(`device-${mobile.devices.length + 1}`, request.deviceName ?? 'Phone'),
          ],
        };
      return { status: request ? 'approved' : 'pairing_not_found' };
    },
    rejectMobilePairing: async (id) => ({
      status: settle(id) ? 'rejected' : 'pairing_not_found',
    }),
    revokeMobileDevice: async (id) => {
      const revokedAt = new Date().toISOString();
      mobile = {
        ...mobile,
        devices: mobile.devices.map((item) => (item.id === id ? { ...item, revokedAt } : item)),
      };
      return mobile;
    },
  };

  Object.assign(globalThis, { e2e, electronAPI });
}
