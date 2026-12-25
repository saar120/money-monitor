import type { BrowserWindowConstructorOptions, TitleBarOverlayOptions } from 'electron';

/** Same values as the UI canvas (`--bg-primary`), so the window opens in the page's colour. */
const CANVAS = { light: '#f4f6fa', dark: '#171e2c' };
const CONTROL_SYMBOLS = { light: '#15223b', dark: '#f1f5ff' };

/** Height of a Windows 11 title bar that holds app content. The UI reads it from `env(titlebar-area-height)`. */
const TITLE_BAR_HEIGHT = 48;

export function windowBackground(platform: NodeJS.Platform, dark: boolean): string {
  // macOS draws its vibrancy material behind a transparent window.
  if (platform === 'darwin') return '#00000000';
  return dark ? CANVAS.dark : CANVAS.light;
}

/** Transparent, so the page shows through behind the window controls. */
export function titleBarOverlay(dark: boolean): TitleBarOverlayOptions {
  return {
    color: '#00000000',
    symbolColor: dark ? CONTROL_SYMBOLS.dark : CONTROL_SYMBOLS.light,
    height: TITLE_BAR_HEIGHT,
  };
}

export function windowChrome(options: {
  platform: NodeJS.Platform;
  dark: boolean;
  customTitleBar: boolean;
}): BrowserWindowConstructorOptions {
  const { platform, dark, customTitleBar } = options;
  const backgroundColor = windowBackground(platform, dark);
  if (platform === 'darwin') {
    return {
      backgroundColor,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 20, y: 19 },
      vibrancy: 'under-window',
      visualEffectState: 'followWindow',
      acceptFirstMouse: true, // respond to the first click on an unfocused window
    };
  }
  return {
    backgroundColor,
    autoHideMenuBar: true,
    ...(customTitleBar
      ? { titleBarStyle: 'hidden' as const, titleBarOverlay: titleBarOverlay(dark) }
      : {}),
  };
}
