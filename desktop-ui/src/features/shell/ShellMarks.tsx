import type { AccountType } from '@shared/types';
import { CategoryMark } from '@/domain/CategoryMark';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { MerchantMark } from '@/domain/MerchantMark';

export type ShellMarkProps =
  | {
      readonly kind: 'merchant';
      readonly description: string;
      readonly category?: string | null;
      readonly categoryColor?: string | null;
    }
  | {
      readonly kind: 'category';
      readonly category: string;
      readonly label?: string;
      readonly color?: string | null;
    }
  | {
      readonly kind: 'institution';
      readonly companyId: string;
      readonly type?: AccountType;
    };

/**
 * Loaded lazily by the sidebar so bundled brand logos stay out of the first-load bundle.
 */
export default function ShellMark(props: ShellMarkProps) {
  switch (props.kind) {
    case 'merchant':
      return (
        <MerchantMark
          size={20}
          description={props.description}
          category={props.category}
          categoryColor={props.categoryColor}
        />
      );
    case 'category':
      return (
        <CategoryMark size={20} category={props.category} label={props.label} color={props.color} />
      );
    case 'institution':
      return <InstitutionMark size={20} companyId={props.companyId} type={props.type} />;
  }
}
