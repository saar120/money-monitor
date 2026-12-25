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

export const useThemeChoice = choice.use;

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
  return () => {
    systemDark.removeEventListener('change', onSystemChange);
    unsubscribe?.();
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
