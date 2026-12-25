import { Calendar } from 'lucide-react';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Chip } from '@/ui/Chip';
import type { ActivitySearch } from './search';
import { activityTexts } from './texts';

interface DateRangeProps {
  search: ActivitySearch;
  onChange: (changes: Partial<ActivitySearch>) => void;
}

/** Stands in for the month in the header as a removable chip while showing a date range. */
export function DateRange({ search: { startDate, endDate }, onChange }: DateRangeProps) {
  const text = useText(activityTexts);
  const format = useFormat();
  const day = (value: string | undefined) => (value ? format.date(value, { year: true }) : '…');
  const label = `${day(startDate)} – ${day(endDate)}`;

  return (
    <Chip
      label={label}
      icon={<Calendar size={13} aria-hidden className="text-muted" />}
      removeLabel={text.clear}
      onRemove={() => onChange({ startDate: undefined, endDate: undefined })}
    />
  );
}
