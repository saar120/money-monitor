import type { Page } from '@playwright/test';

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
  sendCommand(command: string): void;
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
export function sendDesktopCommand(page: Page, command: string): Promise<void> {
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
  let onUpdate: ((status: object) => void) | undefined;
  const openSettingsListeners = new Set<() => void>();
  const commandListeners = new Set<(command: string) => void>();
  let revision = 0;
  let updateState: object = { status: 'idle', operationId: 0, revision };
  let autoUpdate = true;
  let mobile = {
    enabled: false,
    transport: { status: 'stopped', diagnostic: 'disabled' } as Record<string, string>,
    pairingAvailable: false,
    pendingRequests: [] as { pairingId: string; deviceName: string }[],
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
  const publish = (state: object) => {
    updateState = { ...state, operationId: 1, revision: ++revision };
    onUpdate?.(updateState);
    return updateState;
  };
  function connect() {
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

  Object.assign(globalThis, {
    e2e,
    electronAPI: {
      platform,
      getAuthToken: () => '',
      getAppVersion: () => '9.9.9-e2e',
      getDataPath: () => '/e2e/data',
      onCommand: (listener: (command: string) => void) => {
        commandListeners.add(listener);
        return () => commandListeners.delete(listener);
      },
      onOpenSettings: (listener: () => void) => {
        openSettingsListeners.add(listener);
        return () => openSettingsListeners.delete(listener);
      },
      getAutoUpdateEnabled: async () => autoUpdate,
      setAutoUpdateEnabled: async (enabled: boolean) => {
        autoUpdate = enabled;
        return { success: true };
      },
      getUpdateState: async () => updateState,
      onUpdateStatus: (listener: (status: object) => void) => {
        onUpdate = listener;
        return () => (onUpdate = undefined);
      },
      checkForUpdates: async () => {
        if (failedUpdateCheck) {
          const error = failedUpdateCheck;
          failedUpdateCheck = undefined;
          publish({ status: 'error', error });
          throw new Error(error);
        }
        return publish(
          update ? { status: 'available', version: update } : { status: 'up-to-date' },
        );
      },
      installUpdate: async () => {
        e2e.installed = true;
      },
      getMobileAccessState: async () => mobile,
      setMobileAccessEnabled: async (enabled: boolean) => {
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
      approveMobilePairing: async (id: string) => {
        const request = settle(id);
        if (request)
          mobile = {
            ...mobile,
            devices: [
              ...mobile.devices,
              device(`device-${mobile.devices.length + 1}`, request.deviceName),
            ],
          };
        return { status: request ? 'approved' : 'pairing_not_found' };
      },
      rejectMobilePairing: async (id: string) => ({
        status: settle(id) ? 'rejected' : 'pairing_not_found',
      }),
      revokeMobileDevice: async (id: string) => {
        const revokedAt = new Date().toISOString();
        mobile = {
          ...mobile,
          devices: mobile.devices.map((item) => (item.id === id ? { ...item, revokedAt } : item)),
        };
        return mobile;
      },
    },
  });
}
