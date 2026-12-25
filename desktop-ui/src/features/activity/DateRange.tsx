import { X } from 'lucide-react';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { IconButton } from '@/ui/IconButton';
import type { ActivitySearch } from './search';
import { activityTexts } from './texts';

interface DateRangeProps {
  search: ActivitySearch;
  onChange: (changes: Partial<ActivitySearch>) => void;
}

/** Stands in for the month while the list shows a range of dates. */
export function DateRange({ search: { startDate, endDate }, onChange }: DateRangeProps) {
  const text = useText(activityTexts);
  const format = useFormat();
  const day = (value: string | undefined) => (value ? format.date(value, { year: true }) : '…');
  return (
    <div className="flex items-center gap-1">
      {day(startDate)} – {day(endDate)}
      <IconButton
        label={text.clear}
        onClick={() => onChange({ startDate: undefined, endDate: undefined })}
      >
        <X size={14} />
      </IconButton>
    </div>
  );
}
