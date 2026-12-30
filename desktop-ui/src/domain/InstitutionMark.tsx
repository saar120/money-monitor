import { ACCOUNT_TYPE_MAP, type AccountType } from '@shared/types';
import { CreditCard, Landmark } from 'lucide-react';
import { Mark, type MarkProps } from '@/ui/Mark';
import { institutionColor, isCompanyId } from './institution-color';

export interface InstitutionMarkProps extends Omit<
  MarkProps,
  'color' | 'glyph' | 'brandPath' | 'icon' | 'letter'
> {
  companyId: string;
  /** Override account type when `companyId` is unknown. */
  type?: AccountType;
}

/** A bank or credit-card pictogram on a stable colour per institution. */
export function InstitutionMark({ companyId, type, ...props }: InstitutionMarkProps) {
  const known = isCompanyId(companyId);
  const color = institutionColor(companyId);
  const accountType = type ?? (known ? ACCOUNT_TYPE_MAP[companyId] : 'bank');
  return (
    <Mark color={color} icon={accountType === 'credit_card' ? CreditCard : Landmark} {...props} />
  );
}
