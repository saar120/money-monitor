import { categoryPalette as palette } from '@shared/design/tokens';
import {
  Landmark,
  GraduationCap,
  Umbrella,
  TrendingUp,
  Layers,
  Bitcoin,
  House,
  Receipt,
  type LucideIcon,
} from 'lucide-react';
const marks: Record<string, { icon: LucideIcon; color: string }> = {
  bank: { icon: Landmark, color: palette[0] },
  brokerage: { icon: TrendingUp, color: palette[3] },
  crypto: { icon: Bitcoin, color: palette[4] },
  pension: { icon: Umbrella, color: palette[10] },
  keren_hishtalmut: { icon: GraduationCap, color: palette[1] },
  fund: { icon: Layers, color: palette[2] },
  real_estate: { icon: House, color: palette[9] },
};
export function mark(type: string) {
  return marks[type] ?? { icon: Receipt, color: palette[11] };
}
