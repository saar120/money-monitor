import { ipcMain, Menu, Notification } from 'electron';
import type { BrowserWindow, IpcMainInvokeEvent, MenuItemConstructorOptions } from 'electron';
import { z } from 'zod';
import type {
  AppCommand,
  ContextMenuItem,
  LanguageChoice,
  ThemeChoice,
} from '../dist/shared/desktop-bridge.js';
import type { MenuLabels } from './menu-labels.js';
import { textMenu } from './menu-template.js';
import {
  contextMenuRequest,
  desktopNotification,
  languageChoice,
  themeChoice,
} from './shell-input.js';

interface NativeShellOptions {
  getWindow(): BrowserWindow | null;
  assertTrusted(event: IpcMainInvokeEvent): void;
  showWindow(): void;
  /** Also brings the window forward. */
  sendCommand(command: AppCommand): void;
  setTheme(theme: ThemeChoice): Promise<void>;
  setLanguage(language: LanguageChoice): Promise<void>;
}

function showContextMenu(
  window: BrowserWindow,
  items: ContextMenuItem[],
  position?: { x: number; y: number },
): Promise<string | null> {
  return new Promise((resolve) => {
    const template = items.map((item): MenuItemConstructorOptions => {
      if (item.type === 'separator') return { type: 'separator' };
      return {
        label: item.label,
        enabled: item.enabled ?? true,
        ...(item.checked === undefined ? {} : { type: 'checkbox', checked: item.checked }),
        click: () => resolve(item.id),
      };
    });
    const zoom = window.webContents.getZoomFactor();
    Menu.buildFromTemplate(template).popup({
      window,
      ...(position ? { x: Math.round(position.x * zoom), y: Math.round(position.y * zoom) } : {}),
      // Runs before the click handler on some platforms, so give the click its turn first.
      callback: () => setTimeout(() => resolve(null), 50),
    });
  });
}

/**
 * Without a reference, a notification is garbage collected and its click is lost. Kept past
 * `close`, because a timed-out Windows notification can still be clicked in the Action Center.
 */
const shownNotifications = new Set<Notification>();

/** The renderer calls added on top of updates and mobile access. Every one checks its sender. */
export function registerNativeShell(options: NativeShellOptions): void {
  const handle = <T>(channel: string, schema: z.ZodType<T>, run: (input: T) => unknown) =>
    ipcMain.handle(channel, (event, input: unknown) => {
      options.assertTrusted(event);
      return run(schema.parse(input));
    });

  handle('shell:set-theme', themeChoice, options.setTheme);
  handle('shell:set-language', languageChoice, options.setLanguage);
  handle('shell:context-menu', contextMenuRequest, ({ items, position }) => {
    const window = options.getWindow();
    return window ? showContextMenu(window, items, position) : null;
  });
  handle('shell:notify', desktopNotification, ({ title, body, command }) => {
    if (!Notification.isSupported()) return;
    const notification = new Notification({ title, body });
    const release = () => shownNotifications.delete(notification);
    notification.on('click', () => {
      release();
      if (command) options.sendCommand(command);
      else options.showWindow();
    });
    notification.on('failed', release);
    shownNotifications.add(notification);
    if (shownNotifications.size > 20) {
      shownNotifications.delete(shownNotifications.values().next().value!);
    }
    notification.show();
  });
}

/** Electron shows no context menu by itself, not even in text fields. */
export function attachTextMenu(window: BrowserWindow, labels: () => MenuLabels): void {
  const { webContents } = window;
  webContents.on('context-menu', (_event, params) => {
    const template = textMenu(params, labels(), {
      replace: (word) => webContents.replaceMisspelling(word),
      learn: (word) => webContents.session.addWordToSpellCheckerDictionary(word),
    });
    if (template.length === 0) return;
    Menu.buildFromTemplate(template).popup({
      window,
      // Lets macOS add Writing Tools, AutoFill and Services.
      frame: params.frame ?? undefined,
    });
  });
}
