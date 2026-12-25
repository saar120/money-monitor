import type { ThemeChoice } from '@shared/desktop-bridge';
import { storedChoice } from '@/lib/stored-choice';
import { bridge } from './bridge';

const choice = storedChoice<ThemeChoice>(
  'money-monitor-theme',
  ['system', 'light', 'dark'],
  bridge?.getAppearance().theme ?? 'system',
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
export function watchAppearance(): void {
  applyTheme();
  systemDark.addEventListener('change', applyTheme);
  bridge?.onAppearanceChange(({ accent }) => {
    document.documentElement.style.setProperty('--system-accent', accent);
    applyTheme();
  });
}

function applyTheme() {
  const theme = choice.get();
  document.documentElement.dataset.theme =
    theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : theme;
}
