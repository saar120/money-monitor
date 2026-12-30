import { categoryIcon, type CategoryIcon } from '@shared/category-icons';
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
  Tag,
  Ticket,
  TrainFront,
  Utensils,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { uncategorized } from '@/lib/category';

const icons: Record<CategoryIcon, LucideIcon> = {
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

/** The pictogram of a category, found by its slug, else by its label. */
export function categoryPictogram(category: string, label?: string): LucideIcon | undefined {
  if (category === uncategorized) return Tag;
  const id = categoryIcon(category) ?? (label ? categoryIcon(label) : undefined);
  return id && icons[id];
}
