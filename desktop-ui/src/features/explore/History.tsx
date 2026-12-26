import { useText } from '@/i18n/text';
import { Skeleton, SkeletonRow } from '@/ui/Skeleton';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { texts } from './texts';
export function Range({ count, onChange }: { count: number; onChange: (count: number) => void }) {
  const text = useText(texts);
  return (
    <SegmentedControl
      label={text.range}
      value={String(count)}
      options={['3', '6', '12'].map((value, index) => ({
        value,
        label: text.months[index] ?? value,
      }))}
      onChange={(value) => onChange(Number(value))}
    />
  );
}
export function Loading({ detail = false }: { detail?: boolean }) {
  return (
    <div aria-busy="true" className="grid gap-5">
      <Skeleton className="h-24 w-72" />
      <Skeleton className={detail ? 'h-40 w-full' : 'h-80 w-full'} />
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
    </div>
  );
}
