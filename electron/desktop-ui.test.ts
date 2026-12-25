import { describe, expect, it } from 'vitest';
import { colors } from '../dist/shared/design/tokens.js';
import { resolveDesktopUi } from './desktop-ui.js';
import { windowChrome } from './window-chrome.js';

describe('desktop UI selection', () => {
  const resolve = (isPackaged: boolean, override?: string) =>
    resolveDesktopUi({ appRoot: 'app', isPackaged, override });

  it('lets only unpackaged runs choose', () => {
    expect(resolve(false).isReact).toBe(false);
    expect(resolve(false, 'react').isReact).toBe(true);
    expect(resolve(true, 'react').isReact).toBe(false);
    expect(resolve(false, 'react').dir).toContain('desktop-ui');
  });

  it('draws its own strip on every Windows, over Mica from Windows 11 22H2 on', () => {
    const vue = windowChrome({
      platform: 'win32',
      dark: true,
      customTitleBar: false,
      windowsRelease: '10.0.22621',
    });
    const win10 = windowChrome({
      platform: 'win32',
      dark: true,
      customTitleBar: true,
      windowsRelease: '10.0.19045',
    });
    const win11 = windowChrome({
      platform: 'win32',
      dark: true,
      customTitleBar: true,
      windowsRelease: '10.0.22621',
    });
    expect(vue.titleBarStyle).toBeUndefined();
    expect(win10).toMatchObject({ titleBarStyle: 'hidden', backgroundColor: colors.dark.frame });
    expect(win10.backgroundMaterial).toBeUndefined();
    expect(win11).toMatchObject({
      titleBarStyle: 'hidden',
      backgroundMaterial: 'mica',
      backgroundColor: '#00000000',
      titleBarOverlay: { color: '#00000000', symbolColor: colors.dark.ink, height: 44 },
    });
  });

  it('uses sidebar vibrancy on macOS for React and under-window for Vue', () => {
    const macReact = windowChrome({ platform: 'darwin', dark: false, customTitleBar: true });
    const macVue = windowChrome({ platform: 'darwin', dark: false, customTitleBar: false });
    expect(macReact).toMatchObject({
      titleBarStyle: 'hiddenInset',
      vibrancy: 'sidebar',
      visualEffectState: 'followWindow',
      trafficLightPosition: { x: 20, y: 19 },
    });
    expect(macVue.vibrancy).toBe('under-window');
  });
});
