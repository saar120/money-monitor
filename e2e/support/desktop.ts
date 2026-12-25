/** What the simulated desktop shell reports. Tailscale and the update server are never contacted. */
export interface DesktopOptions {
  platform: 'darwin' | 'win32';
  /** The update the next check finds, if any. */
  update?: string;
}

/**
 * Installs a simulated `window.electronAPI`. Serialized into the page by Playwright, so it must not
 * refer to anything outside itself. The real bridge is covered by the Electron shell smoke test.
 */
export function installDesktopBridge({ platform, update }: DesktopOptions): void {
  const inFiveMinutes = () => new Date(Date.now() + 300_000).toISOString();
  let onUpdate: ((status: object) => void) | undefined;
  let updateState: object = { status: 'idle', operationId: 0, revision: 0 };
  let autoUpdate = true;
  let mobile = {
    enabled: false,
    transport: { status: 'stopped', diagnostic: 'disabled' } as Record<string, string>,
    pairingAvailable: false,
    pendingRequests: [] as object[],
    devices: [
      {
        id: 'device-1',
        name: 'Old iPhone',
        capabilities: ['read'],
        protocolVersion: 1,
        tokenVersion: 1,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
        revokedAt: null,
      },
    ],
  };
  const publish = (state: object) => {
    updateState = state;
    onUpdate?.(state);
    return state;
  };

  Object.assign(globalThis, {
    electronAPI: {
      platform,
      getAuthToken: () => '',
      getAppVersion: () => '9.9.9-e2e',
      getDataPath: () => '/e2e/data',
      onOpenSettings: () => () => {},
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
      checkForUpdates: async () =>
        publish(
          update
            ? { status: 'ready', version: update, operationId: 1, revision: 1 }
            : { status: 'up-to-date', operationId: 1, revision: 1 },
        ),
      installUpdate: async () => {
        document.documentElement.dataset.e2eInstalled = 'true';
      },
      getMobileAccessState: async () => mobile,
      setMobileAccessEnabled: async (enabled: boolean) => {
        mobile = {
          ...mobile,
          enabled,
          pairingAvailable: enabled,
          transport: enabled
            ? { status: 'running', diagnostic: 'ready', publicUrl: 'https://mac.example.invalid' }
            : { status: 'stopped', diagnostic: 'disabled' },
        };
        return mobile;
      },
      retryMobileAccess: async () => mobile,
      createMobilePairing: async () => {
        mobile = {
          ...mobile,
          pendingRequests: [
            {
              pairingId: 'pairing-1',
              status: 'pending_approval',
              deviceName: 'New iPhone',
              createdAt: new Date().toISOString(),
              expiresAt: inFiveMinutes(),
            },
          ],
        };
        return { status: 'created', encodedPayload: 'e2e-pairing', expiresAt: inFiveMinutes() };
      },
      approveMobilePairing: async () => {
        mobile = {
          ...mobile,
          pendingRequests: [],
          devices: [
            ...mobile.devices,
            { ...mobile.devices[0]!, id: 'device-2', name: 'New iPhone' },
          ],
        };
        return { status: 'approved' };
      },
      rejectMobilePairing: async () => {
        mobile = { ...mobile, pendingRequests: [] };
        return { status: 'rejected' };
      },
      revokeMobileDevice: async (id: string) => {
        mobile = {
          ...mobile,
          devices: mobile.devices.filter((device) => device.id !== id),
        };
        return mobile;
      },
    },
  });
}
