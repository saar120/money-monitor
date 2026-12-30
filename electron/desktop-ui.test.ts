import { describe, expect, it } from 'vitest';
import { colors } from '../dist/shared/design/tokens.js';
import { windowChrome } from './window-chrome.js';

describe('window chrome', () => {
  it('draws its own strip on every Windows, over Mica from Windows 11 22H2 on', () => {
    const win10 = windowChrome({
      platform: 'win32',
      dark: true,
      windowsRelease: '10.0.19045',
    });
    const win11 = windowChrome({
      platform: 'win32',
      dark: true,
      windowsRelease: '10.0.22621',
    });
    expect(win10).toMatchObject({ titleBarStyle: 'hidden', backgroundColor: colors.dark.frame });
    expect(win10.backgroundMaterial).toBeUndefined();
    expect(win11).toMatchObject({
      titleBarStyle: 'hidden',
      backgroundMaterial: 'mica',
      backgroundColor: '#00000000',
      titleBarOverlay: { color: '#00000000', symbolColor: colors.dark.ink, height: 44 },
    });
  });

  it('uses sidebar vibrancy on macOS', () => {
    const mac = windowChrome({ platform: 'darwin', dark: false });
    expect(mac).toMatchObject({
      titleBarStyle: 'hiddenInset',
      vibrancy: 'sidebar',
      visualEffectState: 'followWindow',
      trafficLightPosition: { x: 20, y: 19 },
    });
  });
});
