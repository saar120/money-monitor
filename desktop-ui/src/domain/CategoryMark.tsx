import { categoryIcon, type CategoryIcon } from '@shared/category-icons';
import { merchantInitial } from '@shared/brand-marks';
import { categoryPalette } from '@shared/design/tokens';
import {
  Armchair,
  ArrowLeftRight,
  Car,
  CircleParking,
  Coffee,
  Dumbbell,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  PawPrint,
  Percent,
  PiggyBank,
  Plane,
  Receipt,
  Repeat2,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Ticket,
  TrainFront,
  Utensils,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Mark, type MarkProps } from '@/ui/Mark';

const iconMap: Record<CategoryIcon, LucideIcon> = {
  cart: ShoppingCart,
  dining: Utensils,
  cafe: Coffee,
  fuel: Fuel,
  parking: CircleParking,
  transit: TrainFront,
  car: Car,
  sofa: Armchair,
  home: House,
  bolt: Zap,
  health: HeartPulse,
  fitness: Dumbbell,
  clothing: Shirt,
  bag: ShoppingBag,
  repeat: Repeat2,
  ticket: Ticket,
  plane: Plane,
  education: GraduationCap,
  gift: Gift,
  shield: Shield,
  bank: Landmark,
  savings: PiggyBank,
  tools: Wrench,
  wallet: Wallet,
  transfer: ArrowLeftRight,
  pet: PawPrint,
  receipt: Receipt,
  percent: Percent,
};

function stableColor(name: string): string {
  let hash = 7;
  for (const ch of name) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  }
  return categoryPalette[hash % categoryPalette.length] ?? categoryPalette[0];
}

export interface CategoryMarkProps extends Omit<
  MarkProps,
  'color' | 'glyph' | 'brandPath' | 'icon' | 'letter' | 'hue'
> {
  /** Category slug or name (e.g. 'groceries', 'housing'). */
  category: string;
  /** Optional display name for initial fallback when no pictogram matches. */
  label?: string;
  /** Stored category hex colour. */
  color?: string;
  /** Explicit icon id when already known. */
  icon?: CategoryIcon;
}

export function CategoryMark({ category, label, color, icon, ...props }: CategoryMarkProps) {
  const iconId = icon ?? categoryIcon(category) ?? (label ? categoryIcon(label) : undefined);
  const Icon = iconId ? iconMap[iconId] : undefined;
  const resolvedColor = color ?? stableColor(category);

  if (Icon) {
    return <Mark color={resolvedColor} icon={Icon} {...props} />;
  }
  return <Mark color={resolvedColor} letter={merchantInitial(label ?? category)} {...props} />;
}
