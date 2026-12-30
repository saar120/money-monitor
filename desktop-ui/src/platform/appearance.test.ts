import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import type { Appearance, DesktopBridge } from '@shared/desktop-bridge';
import { afterEach, describe, expect, it, vi } from 'vitest';

const firstPaintPath = resolve(import.meta.dirname, '../../public/first-paint.js');
const firstPaintSource = readFileSync(firstPaintPath, 'utf8');

function createStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

function createEnvironment(options: {
  storage?: Record<string, string>;
  systemDark?: boolean;
  navigatorLanguage?: string;
  electronAPI?: Partial<DesktopBridge>;
}) {
  const localStorage = createStorage(options.storage);
  const styleProps = new Map<string, string>();
  const documentElement = {
    dataset: {} as Record<string, string>,
    lang: '',
    dir: '',
    style: {
      setProperty: (name: string, value: string) => styleProps.set(name, value),
      getPropertyValue: (name: string) => styleProps.get(name) ?? '',
    },
  };
  const mediaListeners = new Set<() => void>();
  const matchMedia = () => ({
    matches: options.systemDark ?? false,
    addEventListener: (_event: string, listener: () => void) => mediaListeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => mediaListeners.delete(listener),
  });
  const windowObj = {
    electronAPI: options.electronAPI,
    matchMedia,
  };

  vi.stubGlobal('window', windowObj);
  vi.stubGlobal('document', { documentElement });
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('matchMedia', matchMedia);
  vi.stubGlobal('navigator', { language: options.navigatorLanguage ?? 'en-US' });

  return { localStorage, documentElement, styleProps, windowObj, matchMedia };
}

function runFirstPaint(env: ReturnType<typeof createEnvironment>) {
  vm.runInNewContext(firstPaintSource, {
    window: env.windowObj,
    document: { documentElement: env.documentElement },
    localStorage: env.localStorage,
    matchMedia: env.matchMedia,
    navigator: { language: navigator.language },
  });
}

describe('desktop appearance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.doUnmock('react');
  });

  it('prefers the Electron shell appearance over stale localStorage and syncs changes without looping', async () => {
    let currentAppearance: Appearance = {
      theme: 'light',
      dark: false,
      accent: '#112233',
      language: 'he',
    };
    const appearanceListeners = new Set<(appearance: Appearance) => void>();
    const setTheme = vi.fn(() => Promise.resolve());
    const setLanguage = vi.fn(() => Promise.resolve());

    const env = createEnvironment({
      storage: { 'money-monitor-theme': 'dark', 'money-monitor-language': 'en' },
      systemDark: true,
      electronAPI: {
        platform: 'darwin',
        getAppearance: () => currentAppearance,
        onAppearanceChange: (cb) => {
          appearanceListeners.add(cb);
          return () => appearanceListeners.delete(cb);
        },
        setTheme,
        setLanguage,
      },
    });

    // first-paint.js agrees with the shell even when localStorage holds stale values.
    runFirstPaint(env);
    expect(env.documentElement.dataset.theme).toBe('light');
    expect(env.documentElement.lang).toBe('he');
    expect(env.documentElement.dir).toBe('rtl');
    expect(env.styleProps.get('--system-accent')).toBe('#112233');

    // Capture React store subscriptions to prove components update when the shell broadcasts.
    const subscribed: Array<{ subscribe: (cb: () => void) => () => void; get: () => unknown }> = [];
    vi.doMock('react', () => ({
      useSyncExternalStore: (subscribe: (cb: () => void) => () => void, get: () => unknown) => {
        subscribed.push({ subscribe, get });
        return get();
      },
    }));

    const themeMod = await import('./theme');
    const langMod = await import('@/i18n/language');

    expect(themeMod.useThemeChoice()).toBe('light');
    expect(langMod.useLanguageChoice()).toBe('he');
    expect(langMod.currentLanguage()).toBe('he');

    const themeNotified = vi.fn();
    const langNotified = vi.fn();
    const unsubThemeStore = subscribed[0]!.subscribe(themeNotified);
    const unsubLangStore = subscribed[1]!.subscribe(langNotified);

    const stopTheme = themeMod.watchAppearance();
    const stopLang = langMod.watchLanguage();
    expect(env.documentElement.dataset.theme).toBe('light');
    expect(env.documentElement.lang).toBe('he');
    expect(env.documentElement.dir).toBe('rtl');

    // A change from the shell updates stored choice, <html>, and subscribers without echoing back.
    currentAppearance = { theme: 'dark', dark: true, accent: '#ff0055', language: 'en' };
    for (const listener of appearanceListeners) listener(currentAppearance);

    expect(subscribed[0]!.get()).toBe('dark');
    expect(subscribed[1]!.get()).toBe('en');
    expect(themeNotified).toHaveBeenCalledTimes(1);
    expect(langNotified).toHaveBeenCalledTimes(1);
    expect(env.localStorage.getItem('money-monitor-theme')).toBe('dark');
    expect(env.localStorage.getItem('money-monitor-language')).toBe('en');
    expect(env.documentElement.dataset.theme).toBe('dark');
    expect(env.styleProps.get('--system-accent')).toBe('#ff0055');
    expect(env.documentElement.lang).toBe('en');
    expect(env.documentElement.dir).toBe('ltr');
    expect(setTheme).not.toHaveBeenCalled();
    expect(setLanguage).not.toHaveBeenCalled();

    unsubThemeStore();
    unsubLangStore();
    stopTheme();
    stopLang();
  });

  it('keeps using localStorage when running in a browser without Electron', async () => {
    const env = createEnvironment({
      storage: { 'money-monitor-theme': 'dark', 'money-monitor-language': 'he' },
      systemDark: false,
    });

    runFirstPaint(env);
    expect(env.documentElement.dataset.theme).toBe('dark');
    expect(env.documentElement.lang).toBe('he');
    expect(env.documentElement.dir).toBe('rtl');
    expect(env.documentElement.dataset.platform).toBe('browser');

    vi.doMock('react', () => ({
      useSyncExternalStore: (_subscribe: (cb: () => void) => () => void, get: () => unknown) =>
        get(),
    }));

    const themeMod = await import('./theme');
    const langMod = await import('@/i18n/language');

    const stopTheme = themeMod.watchAppearance();
    const stopLang = langMod.watchLanguage();
    expect(themeMod.useThemeChoice()).toBe('dark');
    expect(langMod.useLanguageChoice()).toBe('he');
    expect(env.documentElement.dataset.theme).toBe('dark');
    expect(env.documentElement.lang).toBe('he');
    expect(env.documentElement.dir).toBe('rtl');
    stopTheme();
    stopLang();
  });
});
