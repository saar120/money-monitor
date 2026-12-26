import type { LanguageChoice } from '@shared/desktop-bridge';
import { storedChoice } from '@/lib/stored-choice';
import { bridge } from '@/platform/bridge';

export type Language = 'en' | 'he';

const choice = storedChoice<LanguageChoice>(
  'money-monitor-language',
  ['system', 'en', 'he'],
  'system',
  bridge?.getAppearance().language,
);

export const useLanguageChoice = choice.useValue;

export function useLanguage(): Language {
  return resolve(choice.useValue());
}

/** For code outside components. Components use the hook, or they would not update. */
export function currentLanguage(): Language {
  return resolve(choice.get());
}

export function setLanguageChoice(language: LanguageChoice): void {
  choice.set(language);
  // The shell relabels its menus and remembers the choice: its port, and with it localStorage,
  // can change between launches.
  void bridge?.setLanguage(language);
  applyLanguage();
}

export function applyLanguage(): void {
  const language = currentLanguage();
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'he' ? 'rtl' : 'ltr';
}

/** Keeps the stored language choice and `<html>` in step with the desktop shell. */
export function watchLanguage(): () => void {
  applyLanguage();
  const unsubscribe = bridge?.onAppearanceChange(({ language }) => {
    choice.set(language);
    applyLanguage();
  });
  return () => unsubscribe?.();
}

function resolve(value: LanguageChoice): Language {
  if (value !== 'system') return value;
  return navigator.language.toLowerCase().startsWith('he') ? 'he' : 'en';
}
