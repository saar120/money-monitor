import type { BrowserWindowConstructorOptions, TitleBarOverlayOptions } from 'electron';
import { release as osRelease } from 'node:os';
import { colors } from '../dist/shared/design/tokens.js';

/** Height of the Windows 11 / Linux top strip that holds app title, search, and caption controls. */
const TITLE_BAR_HEIGHT = 44;

/** Windows 11 22H2 build number, when Electron's `backgroundMaterial: 'mica'` became available. */
const WIN11_22H2_BUILD = 22621;

export function supportsWindowsMica(
  platform: NodeJS.Platform,
  release: string = osRelease(),
): boolean {
  if (platform !== 'win32') return false;
  const parts = release.split('.').map(Number);
  const major = parts[0] ?? 0;
  const build = parts[2] ?? 0;
  return major > 10 || (major === 10 && build >= WIN11_22H2_BUILD);
}

export function windowBackground(
  platform: NodeJS.Platform,
  dark: boolean,
  options: { mica?: boolean } = {},
): string {
  // macOS vibrancy and Windows 11 Mica draw behind a transparent window.
  if (platform === 'darwin') return '#00000000';
  if (options.mica) return '#00000000';
  return dark ? colors.dark.frame : colors.light.frame;
}

/** Transparent, so the 44px strip shows through behind the native caption buttons. */
export function titleBarOverlay(dark: boolean): TitleBarOverlayOptions {
  return {
    color: '#00000000',
    symbolColor: dark ? colors.dark.ink : colors.light.ink,
    height: TITLE_BAR_HEIGHT,
  };
}

export function windowChrome(options: {
  platform: NodeJS.Platform;
  dark: boolean;
  windowsRelease?: string;
}): BrowserWindowConstructorOptions {
  const { platform, dark, windowsRelease } = options;
  const mica = supportsWindowsMica(platform, windowsRelease);
  const backgroundColor = windowBackground(platform, dark, { mica });

  if (platform === 'darwin') {
    return {
      backgroundColor,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 20, y: 19 },
      vibrancy: 'sidebar',
      visualEffectState: 'followWindow',
      acceptFirstMouse: true, // respond to the first click on an unfocused window
    };
  }

  // Our own strip on every Windows and Linux. Without Mica it stands on the plain frame colour.
  return {
    backgroundColor,
    autoHideMenuBar: true,
    ...(mica ? { backgroundMaterial: 'mica' as const } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarOverlay(dark),
  };
}
