import { Mark } from './design/Mark';

export function MerchantMark({
  name,
  size,
  category,
  categoryColor,
}: {
  name: string;
  size: number;
  category?: string | null;
  categoryColor?: string | null;
}) {
  return <Mark name={name} size={size} category={category} categoryColor={categoryColor} />;
}
