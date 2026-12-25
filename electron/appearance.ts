import { nativeTheme, systemPreferences } from 'electron';
import type { Appearance, LanguageChoice, ThemeChoice } from '../dist/shared/desktop-bridge.js';

function accentColor(): string {
  try {
    const rgba = systemPreferences.getAccentColor(); // RRGGBBAA
    if (/^[0-9a-f]{6}/i.test(rgba)) return `#${rgba.slice(0, 6)}`;
  } catch {
    // Some Linux desktops have no accent colour.
  }
  return nativeTheme.shouldUseDarkColors ? '#0A84FF' : '#007AFF';
}

/**
 * Theme, accent and language as the window and the page see them. `preferences` is shared with
 * the caller, so there is one copy of the choices.
 *
 * `ownsTheme` is false for Vue, which never reports later theme changes: pinning `themeSource`
 * for it would leave `prefers-color-scheme` stuck on the choice from launch.
 */
export function createAppearance(options: {
  preferences: { theme: ThemeChoice; language: LanguageChoice };
  ownsTheme: boolean;
  onChange(): void;
}) {
  const { preferences } = options;
  if (options.ownsTheme) nativeTheme.themeSource = preferences.theme;

  nativeTheme.on('updated', options.onChange);
  if (process.platform === 'darwin') {
    systemPreferences.subscribeNotification(
      'AppleColorPreferencesChangedNotification',
      options.onChange,
    );
  } else {
    systemPreferences.on('accent-color-changed', options.onChange);
  }

  return {
    current(): Appearance {
      const { theme, language } = preferences;
      const dark = theme === 'system' ? nativeTheme.shouldUseDarkColors : theme === 'dark';
      return { theme, dark, accent: accentColor(), language };
    },
    setTheme(next: ThemeChoice): void {
      preferences.theme = next;
      nativeTheme.themeSource = next;
      options.onChange(); // `updated` stays silent when the resolved scheme is the same
    },
  };
}
