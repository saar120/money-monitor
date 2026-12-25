import { Mark } from './design/Mark';

/** The category counterpart of MerchantMark: squircle tile filled with the clamped category colour. */
export function CategoryMark({
  name,
  color,
  size = 36,
}: {
  name: string;
  color: string;
  size?: number;
}) {
  return <Mark name={name} category={name} categoryColor={color} size={size} />;
}
