import { useLanguage, type Language } from './language';

type Texts<T> = Record<Language, T>;

/** English sets the shape; a missing or mistyped Hebrew text is a type error. */
export function defineText<T extends object>(texts: { en: T; he: NoInfer<T> }): Texts<T> {
  return texts;
}

/**
 * The texts in today's language. Always read them through this hook: React Compiler caches
 * the result of a plain `t('home')` and would keep the old language on screen.
 */
export function useText<T>(texts: Texts<T>): T {
  return texts[useLanguage()];
}

const rules = { en: new Intl.PluralRules('en'), he: new Intl.PluralRules('he') };

/** Hebrew has a form for two; English ignores it. */
export function plural(
  language: Language,
  count: number,
  forms: { one: string; two?: string; other: string },
): string {
  const form = rules[language].select(count);
  return (form === 'one' || form === 'two' ? forms[form] : undefined) ?? forms.other;
}
