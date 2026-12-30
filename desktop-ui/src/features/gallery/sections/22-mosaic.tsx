import {
  Coffee,
  Fuel,
  HeartPulse,
  House,
  Plane,
  ShoppingBag,
  ShoppingCart,
  Ticket,
  TrainFront,
  Utensils,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { CategoryMark } from '@/domain/CategoryMark';
import { Button } from '@/ui/Button';
import { CategoryStrip } from '@/ui/CategoryStrip';
import { Mosaic, type MosaicItem } from '@/ui/Mosaic';
import { PageLight } from '@/ui/PageLight';

export const title = 'Page light, category strip, and mosaic';

const baseCategories: readonly MosaicItem[] = [
  {
    id: 'housing',
    label: 'Housing',
    value: 5400,
    color: '#4f7cff',
    icon: <House />,
    mark: <CategoryMark category="housing" color="#4f7cff" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'kids',
    label: 'Kids',
    value: 2350,
    color: '#ff8fc4',
    icon: <Ticket />,
    mark: <CategoryMark category="kids" label="Kids" color="#ff8fc4" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'groceries',
    label: 'Groceries',
    value: 1342,
    color: '#22b573',
    icon: <ShoppingCart />,
    mark: <CategoryMark category="groceries" color="#22b573" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'shopping',
    label: 'Shopping',
    value: 1180,
    color: '#f2528d',
    icon: <ShoppingBag />,
    mark: <CategoryMark category="shopping" color="#f2528d" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'utilities',
    label: 'Utilities',
    value: 585,
    color: '#f5b301',
    icon: <Zap />,
    mark: <CategoryMark category="utilities" color="#f5b301" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'health',
    label: 'Health',
    value: 568,
    color: '#14b8a6',
    icon: <HeartPulse />,
    mark: <CategoryMark category="health" color="#14b8a6" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'dining',
    label: 'Dining',
    value: 549,
    color: '#ff7a45',
    icon: <Utensils />,
    mark: <CategoryMark category="dining" color="#ff7a45" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'fuel',
    label: 'Fuel',
    value: 340,
    color: '#e5484d',
    icon: <Fuel />,
    mark: <CategoryMark category="fuel" color="#e5484d" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'cafe',
    label: 'Cafe',
    value: 190,
    color: '#b47448',
    icon: <Coffee />,
    mark: <CategoryMark category="cafe" color="#b47448" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'transit',
    label: 'Transit',
    value: 145,
    color: '#19b5d8',
    icon: <TrainFront />,
    mark: <CategoryMark category="transport" color="#19b5d8" size={30} />,
    href: '#mosaic',
  },
  {
    id: 'travel',
    label: 'Travel',
    value: 110,
    color: '#6d5ef5',
    icon: <Plane />,
    mark: <CategoryMark category="travel" color="#6d5ef5" size={30} />,
    href: '#mosaic',
  },
];

const alternateCategories: readonly MosaicItem[] = [
  { ...baseCategories[2]!, value: 3900 },
  { ...baseCategories[0]!, value: 3200 },
  { ...baseCategories[3]!, value: 1950 },
  { ...baseCategories[6]!, value: 1420 },
  { ...baseCategories[1]!, value: 980 },
  { ...baseCategories[5]!, value: 760 },
  { ...baseCategories[4]!, value: 490 },
  { ...baseCategories[7]!, value: 210 },
];

const worstCaseCategories: readonly MosaicItem[] = [
  {
    ...baseCategories[0]!,
    label: 'Long housing and municipal property tax category with an eighty character label!',
    value: 11600,
  },
  { ...baseCategories[2]!, label: 'מצרכים וסופרמרקט שכונתי', value: 420 },
  { ...baseCategories[6]!, value: 240 },
  { ...baseCategories[7]!, value: 180 },
  { ...baseCategories[8]!, value: 150 },
];

const datasets = {
  december: { label: 'December', items: baseCategories },
  november: { label: 'November (FLIP)', items: alternateCategories },
  skewed: { label: 'Skewed + 80-char', items: worstCaseCategories },
  empty: { label: 'Empty', items: [] as readonly MosaicItem[] },
} as const;

type DatasetKey = keyof typeof datasets;

export default function MosaicSection() {
  const [dataset, setDataset] = useState<DatasetKey>('december');
  const [picked, setPicked] = useState<string | null>(null);

  const items = datasets[dataset].items;
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const firstColor = sorted[0]?.color ?? null;
  const secondColor = sorted[1]?.color ?? null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(datasets) as DatasetKey[]).map((key) => (
          <Button
            key={key}
            variant={dataset === key ? 'primary' : 'secondary'}
            onClick={() => setDataset(key)}
          >
            {datasets[key].label}
          </Button>
        ))}
        {picked && <span className="ms-auto text-small text-muted">Picked: {picked}</span>}
      </div>

      <div className="relative overflow-hidden rounded-object bg-canvas p-7 shadow-panel">
        <PageLight first={firstColor} second={secondColor} />
        <div className="relative z-1 grid gap-6">
          <div className="text-title">PageLight + CategoryStrip + Mosaic</div>
          <CategoryStrip
            items={items.map((item) => ({
              id: item.id,
              label: item.label,
              value: item.value,
              color: item.color,
              icon: item.icon,
              onSelect: () => setPicked(item.label),
            }))}
            onSelectOther={(folded) => setPicked(`Other (${folded.length})`)}
          />
          {items.length > 0 ? (
            <Mosaic
              items={items.map((item) => ({
                ...item,
                href: undefined,
                onSelect: () => setPicked(item.label),
              }))}
              onSelectOther={(folded) => setPicked(`Other (${folded.length})`)}
            />
          ) : (
            <div className="grid h-[120px] place-items-center rounded-tile bg-fill text-muted">
              No spending in this month
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
