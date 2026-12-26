import { EyeOff } from 'lucide-react';
import { CategoryMark } from '@/domain/CategoryMark';
import { categoryColor } from '@/domain/colors';
import { useText } from '@/i18n/text';
import { validColor, type Fields } from './model';
import { texts } from './texts';
export function Tile({ value, owner }: { value: Fields; owner: string }) {
  const t = useText(texts);
  const color = validColor(value.color) ? value.color : categoryColor(value.name);
  return (
    <span
      className="flex h-[92px] flex-col items-start rounded-card px-3 py-2.5 text-start"
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 17%, var(--raised))`,
        backgroundImage: value.ignored
          ? 'repeating-linear-gradient(135deg, transparent 0 5px, var(--line) 5px 6px)'
          : undefined,
      }}
    >
      <span className="flex w-full items-center justify-between">
        <CategoryMark category={value.name} label={value.label} color={color} />
        {value.ignored && <EyeOff size={15} aria-label={t.excluded} />}
      </span>
      <strong className="mt-auto w-full truncate font-semibold">
        <bdi>{value.label || t.create}</bdi>
      </strong>
      <small className="w-full truncate text-small text-muted">
        <bdi>{owner}</bdi>
      </small>
    </span>
  );
}
