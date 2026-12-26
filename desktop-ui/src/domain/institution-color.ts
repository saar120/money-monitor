import type { CompanyId } from '@shared/types';
import { stableColor } from './colors';

/** Near each institution's real brand colour; never fetched, no bank logos. */
const institutionColors: Record<CompanyId, string> = {
  hapoalim: '#e5484d',
  leumi: '#1c64f2',
  discount: '#1f9d55',
  mizrahi: '#f97316',
  otsarHahayal: '#2563eb',
  mercantile: '#0d9488',
  massad: '#0284c7',
  beinleumi: '#d97706',
  union: '#4f46e5',
  yahav: '#0891b2',
  oneZero: '#6d5ef5',
  isracard: '#4f7cff',
  amex: '#006fcf',
  max: '#7c3aed',
  visaCal: '#19b5d8',
  beyahadBishvilha: '#ec4899',
  behatsdaa: '#14b8a6',
  pagi: '#6366f1',
};

export function isCompanyId(id: string): id is CompanyId {
  return Object.prototype.hasOwnProperty.call(institutionColors, id);
}

export function institutionColor(id: string): string {
  return isCompanyId(id) ? institutionColors[id] : stableColor(id);
}
