import { expect, test } from '@playwright/test';
import { supportsWindowsMica } from '../window-chrome.js';
import { colors } from '../../dist/shared/design/tokens.js';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import type { AppCommand, Appearance, DesktopBridge } from '../../src/shared/desktop-bridge.js';
import {
  createDataDir,
  launchShell,
  processesUsing,
  removeDataDir,
  shellCommand,
  type LaunchOptions,
  type Shell,
} from './launch.js';

declare global {
  interface Window {
    electronAPI: DesktopBridge;
    firstScript?: { appearance: Appearance; classes: string; accent: string; at: number };
    seen: unknown[];
  }
}

let dataDir: string;
let shell: Shell | undefined;

async function open(options: Partial<LaunchOptions> = {}): Promise<Shell> {
  shell = await launchShell({ dataDir, ...options });
  return shell;
}

test.beforeEach(async () => {
  dataDir = await createDataDir({ APP_THEME: 'dark', APP_LANGUAGE: 'he' });
});

test.afterEach(async () => {
  await shell?.quit();
  shell = undefined;
  await removeDataDir(dataDir);
});

test('opens the UI on isolated data, keeps secrets encrypted and quits cleanly', async () => {
  const { page, quit } = await open();
  await expect(page).toHaveTitle(/Money Monitor$/);
  await expect(page.locator('#root')).not.toBeEmpty();

  const bridge = await page.evaluate(() => ({
    dataPath: window.electronAPI.getDataPath(),
    token: window.electronAPI.getAuthToken(),
    platform: window.electronAPI.platform,
    supportsUpdates: window.electronAPI.supportsUpdates,
  }));
  expect(bridge).toMatchObject({ dataPath: dataDir, platform: process.platform });
  expect(bridge.supportsUpdates).toBe(Boolean(process.env.MM_SHELL_EXECUTABLE));
  expect(bridge.token).toMatch(/^[0-9a-f]{64}$/);

  // SQLite answers through the API, and only with the token.
  const accounts = (headers: Record<string, string>) =>
    page.request.get(new URL('/api/accounts', page.url()).href, { headers });
  expect((await accounts({})).status()).toBe(401);
  const listed = await accounts({ Authorization: `Bearer ${bridge.token}` });
  expect(await listed.json()).toEqual({ accounts: [] });

  const config = JSON.parse(await readFile(join(dataDir, 'config.json'), 'utf8'));
  expect(config.CREDENTIALS_MASTER_KEY).toMatch(/^enc:/);

  expect(await quit()).toBe(0);
  await expect.poll(() => processesUsing(dataDir)).toEqual([]);
});

test('quits cleanly when a client stalls partway through HTTP headers', async () => {
  const { page, quit } = await open();
  const { hostname, port } = new URL(page.url());
  const client = createConnection(Number(port), hostname);
  try {
    await once(client, 'connect');
    // Windows can report a reset when the server closes the unfinished request.
    client.on('error', () => {});
    client.write('GET /api/accounts HTTP/1.1\r\nHost: localhost\r\n');
    expect(await quit()).toBe(0);
  } finally {
    client.destroy();
  }
});

test('gives the page its theme, accent and language before the first script and the first paint', async () => {
  const { app, page } = await open();
  // Records what the page can see when the parser reaches its first script.
  await page.addInitScript(() => {
    new MutationObserver((_changes, observer) => {
      if (!document.querySelector('script')) return;
      observer.disconnect();
      const root = document.documentElement;
      window.firstScript = {
        appearance: window.electronAPI.getAppearance(),
        classes: root.className,
        accent: root.style.getPropertyValue('--system-accent'),
        at: performance.now(),
      };
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();

  const first = await page.evaluate(() => window.firstScript);
  expect(first?.appearance).toMatchObject({ theme: 'dark', dark: true, language: 'he' });
  expect(first?.appearance.accent).toMatch(/^#[0-9a-f]{6}$/i);
  expect(first?.accent).toBe(first?.appearance.accent);
  expect(first?.classes).toContain(`platform-${process.platform}`);

  const firstPaint = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) => resolve(list.getEntries()[0].startTime)).observe({
          type: 'paint',
          buffered: true,
        });
      }),
  );
  expect(first?.at).toBeLessThan(firstPaint);

  if (process.platform !== 'darwin') {
    const background = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].getBackgroundColor(),
    );
    // Electron returns RGB only. Check the Mica selection separately.
    const mica = supportsWindowsMica(process.platform);
    expect(await page.evaluate(() => document.documentElement.dataset.material)).toBe(
      mica ? 'mica' : undefined,
    );
    const expected = mica ? '#000000' : colors.dark.frame;
    expect(background.toLowerCase()).toBe(expected);
  }
});

test('remembers window bounds across launches', async () => {
  const first = await open();
  // Keep the window off-centre but fully inside the runner's usable display.
  // macOS moves windows that extend past the Dock or screen edge on launch.
  const bounds = await first.app.evaluate(({ BrowserWindow, screen }) => {
    const area = screen.getPrimaryDisplay().workArea;
    const width = Math.min(960, area.width);
    const height = Math.min(640, area.height);
    const next = {
      x: area.x + Math.floor((area.width - width) / 4),
      y: area.y + Math.floor((area.height - height) / 4),
      width,
      height,
    };
    BrowserWindow.getAllWindows()[0].setBounds(next);
    return next;
  });
  await expect
    .poll(() =>
      first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds()),
    )
    .toEqual(bounds);
  expect(await first.quit()).toBe(0);

  const second = await open();
  const restored = await second.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getBounds(),
  );
  expect(restored).toEqual(bounds);
});

test('reopens maximised', async () => {
  test.skip(!process.env.CI, 'maximising shows the window');
  await writeFile(
    join(dataDir, 'window-state.json'),
    JSON.stringify({ bounds: { x: 120, y: 90, width: 960, height: 640 }, maximized: true }),
  );
  const { app } = await open({ visible: true });
  const isMaximized = () =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized());
  await expect.poll(isMaximized).toBe(true);
});

test('packs only the built app', async () => {
  test.skip(!process.env.MM_SHELL_EXECUTABLE, 'Needs a packaged app');
  const { app } = await open();
  const packed = await app.evaluate(({ app: electron }) =>
    process.getBuiltinModule('node:fs').readdirSync(electron.getAppPath()),
  );
  // A platform `files` list with only exclusions makes electron-builder pack the whole folder, `data/` included.
  expect(packed.sort()).toEqual(['desktop-ui', 'dist', 'electron', 'node_modules', 'package.json']);
});

test('blocks remote content', async () => {
  const { page } = await open();
  const blocked = await page.evaluate(async () => {
    const violations: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) =>
      violations.push(event.effectiveDirective),
    );
    await fetch('https://example.com/').catch(() => undefined);
    for (const tag of ['img', 'script'] as const) {
      const element = document.createElement(tag);
      const settled = new Promise((resolve) => element.addEventListener('error', resolve));
      element.src = 'https://example.com/x';
      document.body.append(element);
      await settled;
    }
    return violations;
  });
  expect(blocked).toEqual(['connect-src', 'img-src', 'script-src-elem']);
});

test('lets file inputs and downloads through to the native dialogs', async () => {
  const { app, page } = await open();
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    document.body.append(input);
    input.click();
  });
  expect(await chooser).toBeTruthy();

  const target = join(dataDir, 'export.csv');
  // A save path stands in for the save dialog, which nobody could answer here.
  await app.evaluate(({ session }, path) => {
    session.defaultSession.once('will-download', (_event, item) => item.setSavePath(path));
  }, target);
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['date,amount\n']));
    link.download = 'export.csv';
    link.click();
  });
  await expect.poll(() => readFile(target, 'utf8').catch(() => '')).toBe('date,amount\n');
});

test('hands a second launch over to the running window', async () => {
  const { app } = await open();
  await app.evaluate(({ app: electron }) => {
    electron.once('second-instance', () => Object.assign(globalThis, { sawSecond: true }));
  });
  const { executablePath, args, env } = shellCommand({ dataDir });
  const electron = executablePath ?? (createRequire(import.meta.url)('electron') as string);
  const second = spawn(electron, args, { env, stdio: 'ignore' });
  expect(await once(second, 'exit')).toEqual([0, null]);
  await expect
    .poll(() => app.evaluate(() => (globalThis as { sawSecond?: boolean }).sawSecond))
    .toBe(true);
});

test('drives the page from the menu and follows its theme and language', async () => {
  const { app, page } = await open();
  await page.evaluate(() => {
    window.seen = [];
    window.electronAPI.onCommand((command: AppCommand) => window.seen.push(command));
    window.electronAPI.onAppearanceChange((next) =>
      // The getter must already agree inside the callback.
      window.seen.push([next, window.electronAPI.getAppearance()]),
    );
  });

  await app.evaluate(({ Menu }) => {
    const click = (menu: Electron.Menu | null | undefined, accelerator: string): boolean =>
      !!menu?.items.some((item) => {
        if (item.accelerator === accelerator) item.click();
        return item.accelerator === accelerator || click(item.submenu, accelerator);
      });
    click(Menu.getApplicationMenu(), 'CmdOrCtrl+2');
  });
  await expect.poll(() => page.evaluate(() => window.seen)).toEqual(['go:activity']);

  await page.evaluate(() => window.electronAPI.setTheme('light'));
  await page.evaluate(() => window.electronAPI.setLanguage('en'));
  const latest = expect.objectContaining({ theme: 'light', dark: false, language: 'en' });
  await expect.poll(() => page.evaluate(() => window.seen)).toContainEqual([latest, latest]);
  const themeSource = await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource);
  expect(themeSource).toBe('light');
  const config = JSON.parse(await readFile(join(dataDir, 'config.json'), 'utf8'));
  expect(config).toMatchObject({ APP_THEME: 'light', APP_LANGUAGE: 'en' });

  // Input is validated in the main process, whatever the page sends.
  const rejected = await page.evaluate(() =>
    window.electronAPI.setTheme('neon' as 'dark').then(
      () => false,
      () => true,
    ),
  );
  expect(rejected).toBe(true);
});
