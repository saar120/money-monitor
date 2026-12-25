import { ChevronLeft, ChevronRight } from 'lucide-react';
import { defineText, useText } from '@/i18n/text';
import { shiftMonth, type Month } from '@/lib/month';
import { IconButton } from './IconButton';
import { inputClass } from './Field';

const texts = defineText({
  en: { previous: 'Previous month', next: 'Next month', month: 'Month' },
  he: { previous: 'החודש הקודם', next: 'החודש הבא', month: 'חודש' },
});

export function MonthStepper({
  month,
  onChange,
}: {
  month: Month;
  onChange: (month: Month) => void;
}) {
  const text = useText(texts);
  return (
    <div className="flex items-center gap-1">
      <IconButton label={text.previous} onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={16} className="rtl:rotate-180" />
      </IconButton>
      <input
        type="month"
        aria-label={text.month}
        value={month}
        onChange={(event) => {
          // Empty while the person is still typing a date.
          if (event.target.value) onChange(event.target.value);
        }}
        className={inputClass}
      />
      <IconButton label={text.next} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={16} className="rtl:rotate-180" />
      </IconButton>
    </div>
  );
}
