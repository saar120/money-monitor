// Sets theme, language, direction and platform on <html> before anything is painted.
// A separate file because the page's CSP allows no inline scripts. After start-up,
// src/i18n/language.ts and src/platform/theme.ts keep these up to date.
(() => {
  const root = document.documentElement;
  const desktop = window.electronAPI;
  const appearance = desktop?.getAppearance?.();

  const storedTheme = localStorage.getItem('money-monitor-theme');
  const theme =
    storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system'
      ? storedTheme
      : 'system';
  const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = appearance
    ? appearance.dark
      ? 'dark'
      : 'light'
    : theme === 'system'
      ? systemDark
        ? 'dark'
        : 'light'
      : theme;

  const choice = appearance
    ? appearance.language
    : (localStorage.getItem('money-monitor-language') ?? 'system');
  const language =
    choice === 'he' || choice === 'en'
      ? choice
      : navigator.language.toLowerCase().startsWith('he')
        ? 'he'
        : 'en';
  root.lang = language;
  root.dir = language === 'he' ? 'rtl' : 'ltr';

  root.dataset.platform =
    { darwin: 'mac', win32: 'windows', linux: 'linux' }[desktop?.platform] ?? 'browser';
  if (appearance?.accent) root.style.setProperty('--system-accent', appearance.accent);
})();
