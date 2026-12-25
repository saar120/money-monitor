import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppCommand,
  Appearance,
  DesktopBridge,
  Unsubscribe,
} from '../dist/shared/desktop-bridge.js' with { 'resolution-mode': 'import' };

// Synchronous, so the token and the appearance exist before the first script on the page runs.
const bootstrap = ipcRenderer.sendSync('renderer:bootstrap') as {
  origin: string;
  token: string;
  version: string;
  dataPath: string;
  appearance: Appearance;
  material?: 'mica' | null;
  fullscreen?: boolean;
} | null;

let appearance: Appearance = bootstrap?.appearance ?? {
  theme: 'system',
  dark: false,
  accent: '#007AFF',
  language: 'system',
};

function isTrustedDocument(): boolean {
  const trustedOrigin = bootstrap?.origin;
  if (!trustedOrigin) return false;

  try {
    const current = new URL(window.location.href);
    return (
      current.origin === trustedOrigin &&
      current.username.length === 0 &&
      current.password.length === 0
    );
  } catch {
    return false;
  }
}

function subscribe<T>(channel: string, callback: (value: T) => void): Unsubscribe {
  const listener = (_event: Electron.IpcRendererEvent, value: T) => {
    if (isTrustedDocument()) callback(value);
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

// ── Root element: platform classes, accent colour, window focus ─────────────

function applyAccent(): void {
  document.documentElement?.style.setProperty('--system-accent', appearance.accent);
}

function prepareRoot(): void {
  const root = document.documentElement;
  root.classList.add('electron', `platform-${process.platform}`);
  if (bootstrap?.material) root.dataset.material = bootstrap.material;
  if (bootstrap?.fullscreen) root.dataset.fullscreen = 'true';
  applyAccent();
}

// The preload runs before the parser creates <html>. Waiting for DOMContentLoaded would be too
// late: module scripts and the first paint can come earlier.
if (document.documentElement) prepareRoot();
else {
  new MutationObserver((_changes, observer) => {
    if (!document.documentElement) return;
    observer.disconnect();
    prepareRoot();
  }).observe(document, { childList: true });
}

// Registered before any page listener, so `getAppearance()` is current inside their callbacks.
ipcRenderer.on('shell:appearance', (_event, next: Appearance) => {
  appearance = next;
  applyAccent();
});

ipcRenderer.on('shell:focus', (_event, focused: boolean) => {
  const root = document.documentElement;
  if (!root) return;
  root.classList.toggle('window-blurred', !focused);
  if (focused) delete root.dataset.window;
  else root.dataset.window = 'inactive';
});

ipcRenderer.on('shell:fullscreen', (_event, fullscreen: boolean) => {
  const root = document.documentElement;
  if (!root) return;
  if (fullscreen) root.dataset.fullscreen = 'true';
  else delete root.dataset.fullscreen;
});

// Dropping a URL or file onto an Electron window navigates like a browser.
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => event.preventDefault());

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  getAppVersion: () => bootstrap?.version ?? 'unknown',
  getAuthToken: () => (isTrustedDocument() ? (bootstrap?.token ?? '') : ''),
  getDataPath: () => (isTrustedDocument() ? (bootstrap?.dataPath ?? '') : ''),

  getAppearance: () => appearance,
  onAppearanceChange: (callback) => subscribe('shell:appearance', callback),
  setTheme: (theme) => ipcRenderer.invoke('shell:set-theme', theme),
  setLanguage: (language) => ipcRenderer.invoke('shell:set-language', language),

  onCommand: (callback) => subscribe('shell:command', callback),
  onOpenSettings: (callback) =>
    subscribe<AppCommand>('shell:command', (command) => {
      if (command === 'settings') callback();
    }),

  showContextMenu: (items, position) =>
    ipcRenderer.invoke('shell:context-menu', { items, position }),
  notify: (notification) => ipcRenderer.invoke('shell:notify', notification),

  checkForUpdates: () => ipcRenderer.invoke('auto-update:check'),
  getUpdateState: () => ipcRenderer.invoke('auto-update:get-state'),
  installUpdate: () => ipcRenderer.invoke('auto-update:install'),
  getAutoUpdateEnabled: () => ipcRenderer.invoke('auto-update:get-enabled'),
  setAutoUpdateEnabled: (enabled) => ipcRenderer.invoke('auto-update:set-enabled', enabled),
  onUpdateStatus: (callback) => subscribe('auto-update:status', callback),

  // Every mobile access payload is sanitized by MobileAccessControl before it gets here.
  getMobileAccessState: () => ipcRenderer.invoke('mobile-access:get-state'),
  setMobileAccessEnabled: (enabled) => ipcRenderer.invoke('mobile-access:set-enabled', enabled),
  retryMobileAccess: () => ipcRenderer.invoke('mobile-access:retry'),
  createMobilePairing: (replacementDeviceId) =>
    ipcRenderer.invoke('mobile-access:create-pairing', replacementDeviceId),
  approveMobilePairing: (pairingId) =>
    ipcRenderer.invoke('mobile-access:approve-pairing', pairingId),
  rejectMobilePairing: (pairingId) => ipcRenderer.invoke('mobile-access:reject-pairing', pairingId),
  revokeMobileDevice: (deviceId) => ipcRenderer.invoke('mobile-access:revoke-device', deviceId),
} satisfies DesktopBridge);
