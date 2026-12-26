import { COMPANY_IDS, type CompanyId } from '@shared/types';
import type { providerTexts } from './texts';
export type Key = keyof typeof providerTexts.en.fields;
const standard: Key[] = ['username', 'password'];
const fields: Record<CompanyId, Key[]> = {
  hapoalim: ['userCode', 'password'],
  leumi: standard,
  discount: ['id', 'password', 'num'],
  mizrahi: standard,
  otsarHahayal: standard,
  mercantile: ['id', 'password', 'num'],
  massad: standard,
  beinleumi: standard,
  union: standard,
  yahav: ['username', 'nationalID', 'password'],
  isracard: ['id', 'card6Digits', 'password'],
  amex: ['username', 'card6Digits', 'password'],
  max: standard,
  visaCal: standard,
  beyahadBishvilha: ['id', 'password'],
  oneZero: ['email', 'password', 'phoneNumber'],
  behatsdaa: [],
  pagi: [],
};
export type Pair = { key: string; value: string };
export function emptyFields(id: string): Pair[] {
  const keys = COMPANY_IDS.find((key) => key === id);
  return keys && fields[keys].length
    ? fields[keys].map((key) => ({ key, value: '' }))
    : [{ key: '', value: '' }];
}
export function credentials(pairs: Pair[]) {
  const filled = pairs.filter((p) => p.key.trim() || p.value);
  if (!filled.length || filled.some((p) => !p.key.trim() || !p.value.trim())) return null;
  const record = Object.fromEntries(filled.map((p) => [p.key.trim(), p.value]));
  return Object.keys(record).length === filled.length ? record : null;
}
