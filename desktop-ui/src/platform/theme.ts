import type { ThemeChoice } from '@shared/desktop-bridge';
import { storedChoice } from '@/lib/stored-choice';
import { bridge } from './bridge';

const choice = storedChoice<ThemeChoice>(
  'money-monitor-theme',
  ['system', 'light', 'dark'],
  'system',
  bridge?.getAppearance().theme,
);
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

export const useThemeChoice = choice.useValue;

export function setThemeChoice(theme: ThemeChoice): void {
  choice.set(theme);
  // The shell also paints: the window behind the page, its title bar and native menus.
  void bridge?.setTheme(theme);
  applyTheme();
}

/** Keeps `<html>` in step with the choice, the system and the system's accent colour. */
export function watchAppearance(): () => void {
  const appearance = bridge?.getAppearance();
  if (appearance?.accent) {
    document.documentElement.style.setProperty('--system-accent', appearance.accent);
  }
  applyTheme(appearance?.dark);
  const onSystemChange = () => applyTheme(bridge?.getAppearance().dark);
  systemDark.addEventListener('change', onSystemChange);
  const unsubscribe = bridge?.onAppearanceChange(({ theme, dark, accent }) => {
    document.documentElement.style.setProperty('--system-accent', accent);
    choice.set(theme);
    applyTheme(dark);
  });
  const onFocus = () => {
    delete document.documentElement.dataset.window;
  };
  const onBlur = () => {
    document.documentElement.dataset.window = 'inactive';
  };
  const canListenWindow = !bridge && typeof window.addEventListener === 'function';
  if (canListenWindow) {
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
  }
  return () => {
    systemDark.removeEventListener('change', onSystemChange);
    unsubscribe?.();
    if (canListenWindow) {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    }
  };
}

function applyTheme(resolvedDark?: boolean) {
  if (resolvedDark !== undefined) {
    document.documentElement.dataset.theme = resolvedDark ? 'dark' : 'light';
    return;
  }
  const theme = choice.get();
  document.documentElement.dataset.theme =
    theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : theme;
}
