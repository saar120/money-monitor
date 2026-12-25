import { describe, expect, it } from 'vitest';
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

  it('keeps the system title bar on Windows until the UI can draw one', () => {
    const vue = windowChrome({ platform: 'win32', dark: true, customTitleBar: false });
    const react = windowChrome({ platform: 'win32', dark: true, customTitleBar: true });
    expect(vue.titleBarStyle).toBeUndefined();
    expect(react).toMatchObject({ titleBarStyle: 'hidden', backgroundColor: '#171e2c' });
  });
});
