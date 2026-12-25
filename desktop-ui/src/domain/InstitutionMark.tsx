import { categoryPalette } from '@shared/design/tokens';
import { ACCOUNT_TYPE_MAP, type AccountType, type CompanyId } from '@shared/types';
import { CreditCard, Landmark } from 'lucide-react';
import { Mark, type MarkProps } from '@/ui/Mark';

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

function isCompanyId(id: string): id is CompanyId {
  return Object.prototype.hasOwnProperty.call(institutionColors, id);
}

function stableColor(id: string): string {
  let hash = 7;
  for (const ch of id) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  }
  return categoryPalette[hash % categoryPalette.length] ?? categoryPalette[0];
}

export interface InstitutionMarkProps extends Omit<
  MarkProps,
  'color' | 'glyph' | 'brandPath' | 'icon' | 'letter' | 'hue'
> {
  companyId: string;
  /** Override account type when `companyId` is unknown. */
  type?: AccountType;
}

/** A bank or credit-card pictogram on a stable colour per institution. */
export function InstitutionMark({ companyId, type, ...props }: InstitutionMarkProps) {
  const known = isCompanyId(companyId);
  const color = known ? institutionColors[companyId] : stableColor(companyId);
  const accountType = type ?? (known ? ACCOUNT_TYPE_MAP[companyId] : 'bank');
  return (
    <Mark color={color} icon={accountType === 'credit_card' ? CreditCard : Landmark} {...props} />
  );
}
