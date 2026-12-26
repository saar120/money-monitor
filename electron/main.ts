import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  powerMonitor,
  powerSaveBlocker,
  safeStorage,
  screen,
  shell,
  Tray,
} from 'electron';
import pkg from 'electron-updater';
const { autoUpdater } = pkg;
import { randomBytes } from 'node:crypto';
import { basename, join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { NodeExecFileAdapter } from './mobile-access/exec-file-adapter.js';
import type {
  AppCommand,
  MobileAccessControlSnapshot,
  UpdateSnapshot,
} from '../dist/shared/desktop-bridge.js';
import { createAppearance } from './appearance.js';
import { resolveDesktopUi } from './desktop-ui.js';
import { menuLabels } from './menu-labels.js';
import { applicationMenu } from './menu-template.js';
import { MobileAccessControl } from './mobile-access/mobile-access-control.js';
import { MobileAccessRuntime } from './mobile-access/mobile-access-runtime.js';
import { FileServeOwnershipStore } from './mobile-access/serve-ownership-store.js';
import { resolveTailscaleExecutable } from './mobile-access/tailscale-executable.js';
import { TailscaleServeCoordinator } from './mobile-access/tailscale-serve-coordinator.js';
import { attachTextMenu, registerNativeShell } from './native-shell.js';
import { startDesktopServer } from './security/desktop-server-bind-policy.js';
import { isTrustedRendererURL, safeExternalURL } from './security/trusted-renderer.js';
import { parsePreferences } from './shell-input.js';
import {
  supportsWindowsMica,
  titleBarOverlay,
  windowBackground,
  windowChrome,
} from './window-chrome.js';
import { MIN_SIZE, readWindowState, restoreWindow, trackWindowState } from './window-state.js';

const execFileAsync = promisify(execFile);

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

// ── Set app name FIRST (affects userData path and menu bar) ─────────────────
// IMPORTANT: Must be set before any call to app.getPath('userData'), because
// Electron caches the path on first access.  The package.json "name" is
// "money-monitor" but we want the userData dir to be "Money Monitor".
app.name = 'Money Monitor';

// One running app per data directory, so an isolated test run never meets the installed app.
// `exit` stops here; after `quit` the rest of this module would still open the database.
if (!app.requestSingleInstanceLock()) app.exit(0);

if (isWin) {
  // Must equal the appId in package.json, which the installer puts on the Start menu shortcut.
  // Without a match, Windows drops notifications and splits the taskbar icon.
  app.setAppUserModelId(app.isPackaged ? 'com.money-monitor.app' : process.execPath);
  // Translated x64 apps can stall before showing a window with virtual GPU drivers.
  if (app.runningUnderARM64Translation) app.disableHardwareAcceleration();
}

// ── Fix PATH for packaged macOS apps (Finder/Spotlight launch with minimal PATH) ─
if (isMac && !process.env.PATH?.includes('/usr/local/bin')) {
  try {
    const shellPath = execFileSync('/bin/zsh', ['-ilc', 'echo $PATH'], {
      encoding: 'utf8',
      timeout: 5000,
    }).trim();
    process.env.PATH = shellPath;
  } catch (e) {
    console.warn('[Electron] Failed to resolve shell PATH:', e instanceof Error ? e.message : e);
  }
}

// ── 1. Set data directory BEFORE any backend import ──────────────────────────
const dataDir = app.getPath('userData');
process.env.MONEY_MONITOR_DATA_DIR = dataDir;

// ── 2. Auto-generate auth token for this session ────────────────────────────
const authToken = randomBytes(32).toString('hex');
process.env.API_TOKEN = authToken;

// ── 3. UI, theme and language, known before the window opens ────────────────
const desktopUi = resolveDesktopUi({
  appRoot: join(__dirname, '..'),
  isPackaged: app.isPackaged,
  override: process.env.MM_DESKTOP_UI,
});
const preferences = parsePreferences(readTextFile(join(dataDir, 'config.json')));
let appearance: ReturnType<typeof createAppearance> | null = null;
const windowStateFile = join(dataDir, 'window-state.json');

/** Automated runs set this so no window appears on the developer's screen. */
const isHiddenRun = process.env.MM_SHELL_HIDDEN === '1';

function readTextFile(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function updateDockIcon(): void {
  if (!isMac || !app.dock) return;

  const filename = nativeTheme.shouldUseDarkColors ? 'icon-dark.png' : 'icon-1024.png';
  const icon = nativeImage.createFromPath(join(__dirname, 'icons', filename));
  if (!icon.isEmpty()) app.dock.setIcon(icon);
}

// ── 5. Menus ────────────────────────────────────────────────────────────────
function currentLabels() {
  return menuLabels(preferences.language, app.getLocale());
}

function buildMenus(): void {
  const labels = currentLabels();
  const template = applicationMenu({
    platform: process.platform,
    isPackaged: app.isPackaged,
    appCommands: desktopUi.isReact,
    labels,
    send: sendCommand,
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: labels.open, click: showMainWindow },
      { label: labels.syncAccounts, click: syncAccounts },
      { type: 'separator' },
      { label: isMac ? labels.quit : labels.exit, click: () => app.quit() },
    ]),
  );
}

// ── 6. Prevent macOS App Nap from suspending background work ─────────────────
// 'prevent-app-suspension' keeps the process alive for cron jobs and SSE
// streams without preventing the display from sleeping.
const powerSaveId = powerSaveBlocker.start('prevent-app-suspension');
console.log(`[Electron] Power save blocker started (id: ${powerSaveId})`);

// ── 7. Window management ─────────────────────────────────────────────────────
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let mobileAccessControl: MobileAccessControl | null = null;
let trustedRendererOrigin: string | null = null;
let serverPort: number | null = null;
let flushWindowState: () => Promise<void> = async () => {};

function showMainWindow(): void {
  if (!mainWindow) {
    if (serverPort !== null) createWindow(serverPort);
    return;
  }
  if (isHiddenRun) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function sendCommand(command: AppCommand): void {
  showMainWindow();
  mainWindow?.webContents.send('shell:command', command);
}

function assertTrustedRenderer(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): void {
  const senderURL = event.senderFrame?.url ?? event.sender.getURL();
  if (
    event.sender !== mainWindow?.webContents ||
    event.senderFrame !== mainWindow?.webContents.mainFrame ||
    !trustedRendererOrigin ||
    !isTrustedRendererURL(senderURL, trustedRendererOrigin)
  ) {
    throw new Error('Renderer is not authorized for this operation');
  }
}

function unavailableMobileAccessSnapshot(
  lastActionError?: 'invalid_request',
): MobileAccessControlSnapshot {
  return {
    enabled: false,
    transport: {
      status: 'stopped',
      diagnostic: isMac ? 'integrationUnavailable' : 'platformUnsupported',
    },
    pairingAvailable: false,
    pendingRequests: [],
    devices: [],
    ...(lastActionError ? { lastActionError } : {}),
  };
}

function registerMobileAccessIpc(): void {
  ipcMain.handle('mobile-access:get-state', (event) => {
    assertTrustedRenderer(event);
    return mobileAccessControl?.getSnapshot() ?? unavailableMobileAccessSnapshot();
  });

  ipcMain.handle('mobile-access:set-enabled', (event, enabled: unknown) => {
    assertTrustedRenderer(event);
    if (typeof enabled !== 'boolean') return unavailableMobileAccessSnapshot('invalid_request');
    return mobileAccessControl?.setEnabled(enabled) ?? unavailableMobileAccessSnapshot();
  });

  ipcMain.handle('mobile-access:create-pairing', (event, replacementDeviceId: unknown) => {
    assertTrustedRenderer(event);
    if (replacementDeviceId !== undefined && typeof replacementDeviceId !== 'string') {
      return { status: 'unavailable', reason: 'invalid_request' };
    }
    return (
      mobileAccessControl?.createPairing(replacementDeviceId) ?? {
        status: 'unavailable',
        reason: 'pairing_unavailable',
      }
    );
  });

  ipcMain.handle('mobile-access:retry', (event) => {
    assertTrustedRenderer(event);
    return mobileAccessControl?.resume() ?? unavailableMobileAccessSnapshot();
  });

  ipcMain.handle('mobile-access:approve-pairing', (event, pairingId: unknown) => {
    assertTrustedRenderer(event);
    return (
      mobileAccessControl?.approve(typeof pairingId === 'string' ? pairingId : '') ?? {
        status: 'operation_failed',
        reason: 'pairing_unavailable',
      }
    );
  });

  ipcMain.handle('mobile-access:reject-pairing', (event, pairingId: unknown) => {
    assertTrustedRenderer(event);
    return (
      mobileAccessControl?.reject(typeof pairingId === 'string' ? pairingId : '') ?? {
        status: 'operation_failed',
        reason: 'pairing_unavailable',
      }
    );
  });

  ipcMain.handle('mobile-access:revoke-device', (event, deviceId: unknown) => {
    assertTrustedRenderer(event);
    if (!mobileAccessControl || typeof deviceId !== 'string') {
      return unavailableMobileAccessSnapshot('invalid_request');
    }
    return mobileAccessControl.revoke(deviceId);
  });
}

registerMobileAccessIpc();

async function startMobileAccessIfEnabled(): Promise<void> {
  if (!isMac) {
    console.info('[MobileAccess] startupSkipped unsupported platformUnsupported');
    return;
  }

  try {
    const { config, saveConfigFile } = await import('../dist/config.js');
    const connection = await import('../dist/db/connection.js');
    const { db } = connection;
    const { getNetWorth, getNetWorthHistory } = await import('../dist/services/net-worth.js');
    const { createProductionMobileAccess } =
      await import('../dist/mobile/production-mobile-access.js');
    const { createMobileServer } = await import('../dist/mobile/mobile-server.js');
    const advisorSessions = await import('../dist/ai/sessions.js');
    const { chat: advisorChat, categorizeTransactionsByIds } = await import('../dist/ai/agent.js');
    const { advisorReplies } = await import('../dist/ai/advisor-replies.js');

    const mobileServerId = config.MOBILE_SERVER_ID;
    if (!mobileServerId || !config.MOBILE_PUBLIC_ID_KEY) {
      throw new Error('Mobile identity is unavailable');
    }

    const production = createProductionMobileAccess({
      db,
      serverId: mobileServerId,
      publicIdKey: config.MOBILE_PUBLIC_ID_KEY,
      server: {
        displayName: `${app.getName()} on this Mac`,
        serverVersion: app.getVersion(),
        minimumClientVersion: '0.1.0',
      },
      readNetWorthIls: async () => (await getNetWorth()).total,
      readNetWorth: async () => {
        const value = await getNetWorth();
        return {
          total: value.total,
          assetsTotal: value.banksTotal + value.assetsTotal,
          liabilitiesTotal: value.liabilitiesTotal,
        };
      },
      readNetWorthHistory: async (startDate, endDate) => {
        const value = await getNetWorthHistory({ startDate, endDate, granularity: 'monthly' });
        return 'series' in value && value.series
          ? value.series.map(({ date, total, added }) => ({ date, total, added }))
          : [];
      },
      categorizeTransactions: async (ids) => {
        const { categorized } = await categorizeTransactionsByIds(ids);
        return { categorized };
      },
      // The bootstrap ports intentionally retain the real database used for
      // device credentials. While the desktop swaps to its demo database,
      // fail the entire mobile snapshot closed instead of mixing sources.
      isMobileReadAvailable: () => !connection.isDemoMode(),
    });

    const serveCoordinator = new TailscaleServeCoordinator({
      process: new NodeExecFileAdapter(),
      ownershipStore: new FileServeOwnershipStore(
        join(dataDir, 'mobile-access', 'tailscale-serve-ownership.json'),
      ),
      executable: resolveTailscaleExecutable(),
      httpsPort: config.MOBILE_ACCESS_HTTPS_PORT,
    });

    const runtime = new MobileAccessRuntime({
      serverFactory: {
        async start({ host }) {
          const server = createMobileServer({
            bootstrap: production.bootstrapDependencies,
            pairing: production.pairingDependencies,
            transactions: production.transactionDependencies,
            overview: production.overviewDependencies,
            recurringPayments: production.recurringPaymentsDependencies,
            advisor: {
              authenticator: production.deviceRegistry,
              server: { id: mobileServerId },
              available: () => !connection.isDemoMode(),
              list: advisorSessions.listSessions,
              create: advisorSessions.createSession,
              get: advisorSessions.getSession,
              append: advisorSessions.appendMessage,
              replies: advisorReplies,
              chat: (history, context) =>
                advisorChat(history, undefined, { mobileReadOnly: true, ...context }),
            },
          });
          try {
            const port = await server.start({ host });
            return { port, close: server.shutdown };
          } catch {
            await server.shutdown().catch(() => undefined);
            throw new Error('Mobile server startup failed');
          }
        },
      },
      serveCoordinator,
      logger: {
        log({ event, status, diagnostic }) {
          // These are fixed enums. Do not add command output, target URLs,
          // tokens, pairing payloads, or exception text to this log entry.
          console.info(`[MobileAccess] ${event} ${status} ${diagnostic}`);
        },
      },
    });

    const control = new MobileAccessControl({
      runtime,
      persistEnabled(enabled) {
        saveConfigFile({ MOBILE_ACCESS_ENABLED: String(enabled) });
      },
      createPairingManager(publicUrl) {
        return production.createPairingManager(publicUrl);
      },
      deviceRegistry: production.deviceRegistry,
      onPairingManagerChanged(manager) {
        if (!manager) production.clearPairingManager();
      },
    });

    mobileAccessControl = control;
    await control.startFromConfiguration(config.MOBILE_ACCESS_ENABLED);
  } catch {
    mobileAccessControl = null;
    // Mobile Access is opt-in and must never prevent the desktop app from
    // starting. Details are intentionally omitted because import/process
    // errors can contain local paths or command output.
    console.warn('[MobileAccess] startupCompleted failed integrationUnavailable');
  }
}

/** Repaints the native parts of the window and tells the page. */
function broadcastAppearance(): void {
  updateDockIcon();
  if (!appearance || !mainWindow) return;
  const current = appearance.current();
  const usesMica = desktopUi.isReact && supportsWindowsMica(process.platform);
  mainWindow.setBackgroundColor(
    windowBackground(process.platform, current.dark, {
      react: desktopUi.isReact,
      mica: usesMica,
    }),
  );
  if (desktopUi.isReact && !isMac) mainWindow.setTitleBarOverlay(titleBarOverlay(current.dark));
  mainWindow.webContents.send('shell:appearance', current);
}

async function savePreference(
  settings: { APP_THEME: string } | { APP_LANGUAGE: string } | { AUTO_UPDATE_ENABLED: string },
) {
  const { saveConfigFile } = await import('../dist/config.js');
  saveConfigFile({ ...settings });
}

registerNativeShell({
  getWindow: () => mainWindow,
  assertTrusted: assertTrustedRenderer,
  showWindow: showMainWindow,
  sendCommand,
  async setTheme(theme) {
    appearance?.setTheme(theme);
    await savePreference({ APP_THEME: theme });
  },
  async setLanguage(language) {
    preferences.language = language;
    buildMenus();
    broadcastAppearance();
    await savePreference({ APP_LANGUAGE: language });
  },
});

ipcMain.on('renderer:bootstrap', (event) => {
  try {
    assertTrustedRenderer(event);
    event.returnValue = {
      origin: trustedRendererOrigin,
      token: authToken,
      version: app.getVersion(),
      dataPath: dataDir,
      appearance: appearance?.current(),
      material: desktopUi.isReact && supportsWindowsMica(process.platform) ? 'mica' : null,
      fullscreen: mainWindow?.isFullScreen() ?? false,
    };
  } catch {
    event.returnValue = null;
  }
});

function createWindow(port: number) {
  const primary = screen.getPrimaryDisplay();
  const others = screen.getAllDisplays().filter((display) => display.id !== primary.id);
  const restored = restoreWindow(readWindowState(windowStateFile), [
    primary.workArea,
    ...others.map((display) => display.workArea),
  ]);

  mainWindow = new BrowserWindow({
    show: false, // shown on ready-to-show, when there is something to see
    ...restored.bounds,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    icon: join(__dirname, 'icons', isWin ? 'icon.ico' : 'icon-256.png'),
    ...windowChrome({
      platform: process.platform,
      dark: appearance?.current().dark ?? nativeTheme.shouldUseDarkColors,
      customTitleBar: desktopUi.isReact,
    }),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: true,
    },
  });
  flushWindowState = trackWindowState(mainWindow, windowStateFile);
  attachTextMenu(mainWindow, currentLabels);
  const allowsClipboardWrite = (permission: string, url: string) =>
    permission === 'clipboard-sanitized-write' &&
    trustedRendererOrigin !== null &&
    isTrustedRendererURL(url, trustedRendererOrigin);
  mainWindow.webContents.session.setPermissionRequestHandler(
    (_contents, permission, callback, details) =>
      callback(allowsClipboardWrite(permission, details.requestingUrl)),
  );
  mainWindow.webContents.session.setPermissionCheckHandler((_contents, permission, origin) =>
    allowsClipboardWrite(permission, origin),
  );

  mainWindow.once('ready-to-show', () => {
    if (isHiddenRun) return;
    if (restored.maximized) mainWindow?.maximize();
    mainWindow?.show();
  });

  const appOrigin = `http://localhost:${port}`;
  trustedRendererOrigin = appOrigin;
  mainWindow.loadURL(appOrigin);

  // Keep user zoom preferences.
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow?.webContents.setVisualZoomLevelLimits(1, 3);
  });

  // ── Block browser-like navigation (back/forward, dropped URLs, ctrl+click) ──
  const handleNavigation = (event: Electron.Event, url: string) => {
    if (isTrustedRendererURL(url, appOrigin)) return;
    event.preventDefault();
    const externalURL = safeExternalURL(url);
    if (externalURL) void shell.openExternal(externalURL);
  };
  mainWindow.webContents.on('will-navigate', handleNavigation);
  mainWindow.webContents.on('will-redirect', handleNavigation);

  // Block ctrl+click / middle-click / target="_blank" from opening new windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isTrustedRendererURL(url, appOrigin)) {
      const externalURL = safeExternalURL(url);
      if (externalURL) void shell.openExternal(externalURL);
    }
    return { action: 'deny' };
  });

  // The preload turns these into `data-window="inactive"`, `window-blurred`, and `data-fullscreen`.
  mainWindow.on('focus', () => mainWindow?.webContents.send('shell:focus', true));
  mainWindow.on('blur', () => mainWindow?.webContents.send('shell:focus', false));
  mainWindow.on('enter-full-screen', () => mainWindow?.webContents.send('shell:fullscreen', true));
  mainWindow.on('leave-full-screen', () => mainWindow?.webContents.send('shell:fullscreen', false));

  // Hide to tray instead of closing when the user clicks X
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    trustedRendererOrigin = null;
    mainWindow = null;
  });
}

function syncAccounts(): void {
  fetch(`http://localhost:${serverPort}/api/scrape/all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
  }).catch((err) => console.error('[Tray] Scrape request failed:', err));
}

function createTray() {
  let icon: Electron.NativeImage;
  if (isMac) {
    // Electron auto-detects 'Template' in filename and picks up @2x for retina
    icon = nativeImage.createFromPath(join(__dirname, 'icons', 'trayTemplate.png'));
    icon.setTemplateImage(true);
  } else if (isWin) {
    icon = nativeImage.createFromPath(join(__dirname, 'icons', 'icon.ico'));
  } else {
    icon = nativeImage.createFromPath(join(__dirname, 'icons', 'icon-256.png'));
  }
  tray = new Tray(icon);
  tray.setToolTip('Money Monitor');

  // On Windows and Linux a click opens the app; the menu is on the right button.
  if (!isMac) tray.on('click', showMainWindow);
}

// ── Auto-updater ────────────────────────────────────────────────────────────

const UPDATE_CHECK_INTERVAL = 24 * 60 * 60 * 1000; // 24 hours
let updateCheckTimer: ReturnType<typeof setInterval> | null = null;

/** Read the AUTO_UPDATE_ENABLED flag from config.json (defaults to true). */
function isAutoUpdateEnabled(): boolean {
  try {
    const raw = JSON.parse(readFileSync(join(dataDir, 'config.json'), 'utf-8'));
    return raw.AUTO_UPDATE_ENABLED !== 'false';
  } catch {
    return true; // default on
  }
}

/** Persist the AUTO_UPDATE_ENABLED flag to config.json. */
async function setAutoUpdateEnabled(enabled: boolean): Promise<void> {
  await savePreference({ AUTO_UPDATE_ENABLED: String(enabled) });
}

function sendUpdateStatus(
  status: UpdateSnapshot['status'],
  data: { version?: string; percent?: number; error?: string } = {},
) {
  const operationId = updateSnapshot.operationId;
  const revision = updateSnapshot.revision + 1;
  if (updateSnapshot.status === 'ready' && status !== 'ready') {
    if (status === 'error') updateSnapshot = { ...updateSnapshot, warning: data.error, revision };
  } else if (status === 'ready' || status === 'available') {
    if (!data.version) return;
    updateSnapshot = { status, version: data.version, operationId, revision };
  } else if (status === 'downloading') {
    if (!('version' in updateSnapshot)) return;
    updateSnapshot = {
      status,
      version: updateSnapshot.version,
      percent: Math.max(0, Math.min(100, data.percent ?? 0)),
      operationId,
      revision,
    };
  } else if (status === 'error')
    updateSnapshot = { status, error: data.error ?? 'Update failed', operationId, revision };
  else updateSnapshot = { status, operationId, revision };
  mainWindow?.webContents.send('auto-update:status', updateSnapshot);
}

let updateSnapshot: UpdateSnapshot = { status: 'idle', operationId: 0, revision: 0 };
let updateCheck: Promise<UpdateSnapshot> | null = null;
let installOnQuit = false;
function installAcceptedUpdate() {
  if (updateSnapshot.status !== 'ready' || isQuitting) return;
  installOnQuit = true;
  isQuitting = true;
  app.quit();
}
async function checkForUpdate(): Promise<UpdateSnapshot> {
  if (updateCheck) return updateCheck;
  if (isQuitting || updateSnapshot.status === 'ready' || updateSnapshot.status === 'downloading')
    return updateSnapshot;
  updateSnapshot = {
    status: 'checking',
    operationId: updateSnapshot.operationId + 1,
    revision: updateSnapshot.revision + 1,
  };
  const check = autoUpdater
    .checkForUpdatesAndNotify()
    .then(() => updateSnapshot)
    .finally(() => {
      if (updateCheck === check) updateCheck = null;
    });
  updateCheck = check;
  return check;
}
function setupAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    console.log('[AutoUpdater] Checking for updates...');
    sendUpdateStatus('checking');
  });

  autoUpdater.on('update-available', (info) => {
    console.log(`[AutoUpdater] Update available: v${info.version}`);
    sendUpdateStatus('available', { version: info.version });
  });

  autoUpdater.on('update-not-available', () => {
    console.log('[AutoUpdater] App is up to date');
    sendUpdateStatus('up-to-date');
  });

  autoUpdater.on('download-progress', (progress) => {
    console.log(`[AutoUpdater] Download progress: ${Math.round(progress.percent)}%`);
    sendUpdateStatus('downloading', { percent: progress.percent });
  });

  autoUpdater.on('update-downloaded', async (info) => {
    console.log(`[AutoUpdater] Update downloaded: v${info.version}`);
    sendUpdateStatus('ready', { version: info.version });
    const options = {
      type: 'info' as const,
      buttons: ['Restart Now', 'Later'],
      defaultId: 0,
      title: 'Update Ready',
      message: `Version ${info.version} has been downloaded.`,
      detail: 'Restart the application to apply the update.',
    };
    const { response } = mainWindow
      ? await dialog.showMessageBox(mainWindow, options)
      : await dialog.showMessageBox(options);
    if (response === 0) {
      installAcceptedUpdate();
    }
  });

  autoUpdater.on('error', (err) => {
    console.error('[AutoUpdater] Error:', err.message);
    sendUpdateStatus('error', { error: err.message });
  });

  ipcMain.handle('auto-update:check', async (event) => {
    assertTrustedRenderer(event);
    return checkForUpdate();
  });

  ipcMain.handle('auto-update:install', (event) => {
    assertTrustedRenderer(event);
    installAcceptedUpdate();
  });
  ipcMain.handle('auto-update:get-state', (event) => {
    assertTrustedRenderer(event);
    return updateSnapshot;
  });

  ipcMain.handle('auto-update:get-enabled', (event) => {
    assertTrustedRenderer(event);
    return isAutoUpdateEnabled();
  });

  ipcMain.handle('auto-update:set-enabled', async (event, enabled: unknown) => {
    assertTrustedRenderer(event);
    if (typeof enabled !== 'boolean') throw new Error('Invalid auto-update flag');
    await setAutoUpdateEnabled(enabled);
    if (enabled) {
      startPeriodicChecks();
    } else {
      stopPeriodicChecks();
    }
    return { success: true };
  });

  if (isAutoUpdateEnabled()) {
    void checkForUpdate().catch(() => {});
    startPeriodicChecks();
  }
}

function startPeriodicChecks() {
  stopPeriodicChecks();
  updateCheckTimer = setInterval(() => {
    console.log('[AutoUpdater] Periodic update check');
    void checkForUpdate().catch(() => {});
  }, UPDATE_CHECK_INTERVAL);
}

function stopPeriodicChecks() {
  if (updateCheckTimer) {
    clearInterval(updateCheckTimer);
    updateCheckTimer = null;
  }
}

// ── Move-to-Applications prompt (macOS only) ───────────────────────────────
// When the app is launched from outside /Applications (e.g. extracted zip in
// Downloads), offer to move it there.  This replaces the install-mac.command
// script which macOS Gatekeeper blocks as "unsafe".
async function promptMoveToApplications(): Promise<boolean> {
  if (!isMac || !app.isPackaged) return false;

  const appPath = app.getAppPath();
  // In a packaged app, appPath points to the asar inside the .app bundle.
  // Walk up to the .app directory itself.
  const appBundlePath = appPath.replace(/\/Contents\/Resources\/.*$/, '');
  if (appBundlePath === appPath || !appBundlePath.endsWith('.app')) {
    console.warn(
      '[Electron] Could not derive .app bundle path from:',
      appPath,
      '— skipping prompt',
    );
    return false;
  }
  if (appBundlePath.startsWith('/Applications/')) return false;

  // Respect previous "Keep Current Location" choice
  const declinedFlag = join(app.getPath('userData'), '.move-to-applications-declined');
  if (existsSync(declinedFlag)) return false;

  const { response } = await dialog.showMessageBox({
    type: 'question',
    buttons: ['Move to Applications', 'Keep Current Location'],
    defaultId: 0,
    title: 'Move to Applications?',
    message: `${app.name} is not in the Applications folder.`,
    detail:
      'Move it to /Applications for the best experience — it will appear in Launchpad and replace any older version.',
  });

  if (response !== 0) {
    try {
      writeFileSync(declinedFlag, '', { mode: 0o600 });
    } catch {
      /* best-effort */
    }
    return false;
  }

  const dest = `/Applications/${app.name}.app`;
  let rmSucceeded = false;
  try {
    await execFileAsync('/bin/rm', ['-rf', dest], { timeout: 10000 });
    rmSucceeded = true;
    await execFileAsync('/bin/cp', ['-R', appBundlePath, dest], { timeout: 30000 });

    // Relaunch from /Applications using the actual binary name from the running process
    app.relaunch({ execPath: join(dest, 'Contents', 'MacOS', basename(process.execPath)) });
    app.exit(0);
    return true; // unreachable — app.exit() terminates before this
  } catch (e) {
    console.error('[Electron] Failed to move to /Applications:', e);
    const err = e as NodeJS.ErrnoException & { signal?: string };
    const rmNote = rmSucceeded
      ? ' Any existing copy in /Applications has already been removed.'
      : '';
    let detail: string;
    if (err.code === 'EACCES' || err.code === 'EPERM') {
      detail = `Permission denied.${rmNote} Open Finder and drag ${app.name}.app to /Applications manually (you may be prompted for your password).`;
    } else if (err.code === 'ENOSPC') {
      detail = `Not enough disk space in /Applications.${rmNote} Free up some space and try again.`;
    } else if (err.signal === 'SIGTERM' || err.code === 'ETIMEDOUT') {
      detail = `The operation timed out.${rmNote} You can drag ${app.name}.app to /Applications manually.`;
    } else {
      detail = `An unexpected error occurred.${rmNote} You can drag ${app.name}.app to /Applications manually.`;
    }
    dialog.showErrorBox('Could not move app', detail);
    return false;
  }
}

// ── 7. App lifecycle ────────────────────────────────────────────────────────
// CRITICAL: Do NOT top-level await app.whenReady() — it deadlocks in ESM.
app.whenReady().then(async () => {
  try {
    updateDockIcon();
    if (await promptMoveToApplications()) return;

    // About panel
    app.setAboutPanelOptions({
      applicationName: app.name,
      applicationVersion: app.getVersion(),
      copyright: 'Personal Finance Tracker',
      iconPath: join(__dirname, 'icons', 'icon-512.png'),
    });

    if (isHiddenRun) app.dock?.hide();
    appearance = createAppearance({
      preferences,
      ownsTheme: desktopUi.isReact,
      onChange: broadcastAppearance,
    });
    buildMenus();

    // ── Register OS-level safe storage for secrets ────────────────────────────
    // safeStorage uses macOS Keychain, Windows DPAPI, or Linux libsecret to
    // encrypt/decrypt strings.  Registration must happen before the backend
    // import so config.ts can use it when loading secrets from config.json.
    if (
      safeStorage.isEncryptionAvailable() &&
      safeStorage.getSelectedStorageBackend?.() !== 'basic_text'
    ) {
      const { registerSafeStorage } = await import('../dist/safe-storage.js');
      registerSafeStorage({
        encrypt: (plaintext: string) => safeStorage.encryptString(plaintext),
        decrypt: (encrypted: Buffer) => safeStorage.decryptString(encrypted),
      });
      console.log(
        '[Electron] Safe storage registered (backend:',
        safeStorage.getSelectedStorageBackend?.() ?? 'unknown',
        ')',
      );
    } else {
      throw new Error(
        'OS secure storage is unavailable. Unlock your keychain or configure a system keyring, then restart Money Monitor.',
      );
    }

    // Start server import
    const { createServer } = await import('../dist/server.js');
    const { start, shutdown, onResume } = await createServer({
      dashboardDir: desktopUi.dir,
    });
    const port = await startDesktopServer(start);
    serverPort = port;

    console.log(`[Electron] Server started on port ${port}`);

    console.log(`[Electron] Data directory: ${dataDir}`);

    await startMobileAccessIfEnabled();

    createWindow(port);
    createTray();
    buildMenus();

    // Check for updates (only in packaged builds)
    if (app.isPackaged) {
      setupAutoUpdater();
    }

    app.on('activate', showMainWindow);
    app.on('second-instance', showMainWindow);

    // After system sleep, node-cron timers may have drifted, the Telegram
    // polling connection will have dropped, and SSE streams will be stale.
    // Restart all background services and reload the page.
    powerMonitor.on('resume', () => {
      console.log('[Electron] System resumed from sleep — restarting background services');
      if (!isQuitting)
        void onResume().catch((error) => console.error('[Electron] Wake recovery failed:', error));
      void mobileAccessControl?.resume();
      mainWindow?.webContents.reload();
    });

    app.on('before-quit', () => {
      isQuitting = true;
      stopPeriodicChecks();
    });

    let quitting = false;
    app.on('will-quit', (e) => {
      if (quitting) return;
      quitting = true;
      e.preventDefault();
      (async () => {
        const deadline = setTimeout(() => app.exit(1), 30_000);
        try {
          const results = await Promise.allSettled([
            mobileAccessControl?.shutdown(),
            shutdown(),
            flushWindowState(),
          ]);
          const failures = results.filter((result) => result.status === 'rejected');
          if (failures.length)
            throw new AggregateError(
              failures.map((result) => result.reason),
              'Shutdown failed',
            );
        } finally {
          clearTimeout(deadline);
        }
      })()
        .catch((err) => console.error('[Electron] Shutdown error:', err))
        .finally(() => {
          // Cleanup can finish without yielding to the event loop. Electron is then still inside
          // the first quit and ignores the second, leaving a process without a window.
          setImmediate(() => {
            if (installOnQuit) autoUpdater.quitAndInstall();
            else app.quit();
          });
        });
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Electron] Fatal startup error:', err);
    dialog.showErrorBox(
      'Money Monitor Failed to Start',
      `The application could not start:\n\n${message}\n\nPlease check the logs or reinstall.`,
    );
    app.exit(1);
  }
});

// On macOS and Windows, keep the app running in the tray when all windows are closed.
// On Linux, quit when all windows are closed (no tray-on-close convention).
app.on('window-all-closed', () => {
  if (!isMac && !isWin) {
    app.quit();
  }
});
