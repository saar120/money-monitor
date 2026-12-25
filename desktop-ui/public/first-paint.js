// Sets theme, language, direction and platform on <html> before anything is painted.
// A separate file because the page's CSP allows no inline scripts. After start-up,
// src/lib/preferences.ts and src/platform/ keep these up to date.
(() => {
  const root = document.documentElement;
  const desktop = window.electronAPI;
  const appearance = desktop?.getAppearance?.();

  const theme = localStorage.getItem('money-monitor-theme') ?? appearance?.theme ?? 'system';
  const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  const choice = localStorage.getItem('money-monitor-language') ?? appearance?.language ?? 'system';
  const language =
    choice === 'system'
      ? navigator.language.toLowerCase().startsWith('he')
        ? 'he'
        : 'en'
      : choice;
  root.lang = language;
  root.dir = language === 'he' ? 'rtl' : 'ltr';

  root.dataset.platform =
    { darwin: 'mac', win32: 'windows', linux: 'linux' }[desktop?.platform] ?? 'browser';
  if (appearance?.accent) root.style.setProperty('--system-accent', appearance.accent);
})();
