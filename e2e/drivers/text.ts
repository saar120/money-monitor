import type { Locator } from '@playwright/test';

/** Reads `₪1,234.50`, `−₪42.50` or `-42.5` as a number. */
export function parseAmount(text: string): number {
  const negative = /[-−–]/.test(text);
  const value = Number(text.replace(/[^\d.]/g, ''));
  if (Number.isNaN(value) || !/\d/.test(text)) throw new Error(`Not an amount: "${text}"`);
  return negative ? -value : value;
}

/** Text without direction marks and with single spaces. */
export function clean(text: string | null): string {
  return (text ?? '')
    .replace(/[\u200e\u200f\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function textOf(locator: Locator): Promise<string> {
  return clean(await locator.innerText());
}

/** The element's text, or `null` when it is not on screen. */
export function optionalText(locator: Locator): Promise<string | null> {
  return whileShown(locator, () => textOf(locator.first()));
}

/**
 * Reads a part of the page, or `null` when it is not on screen. A part can animate away while it
 * is being read; the reads inside it would then wait for something that never returns.
 */
export async function whileShown<T>(part: Locator, read: () => Promise<T>): Promise<T | null> {
  if (!(await part.count())) return null;
  const gone = part.first().waitFor({ state: 'detached' });
  return Promise.race([read(), gone.then(() => null)]);
}
