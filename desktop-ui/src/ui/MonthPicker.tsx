import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type RefObject } from 'react';
import { useLanguage, type Language } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { thisMonth, type Month } from '@/lib/month';
import { IconButton } from './IconButton';
import { parseTypedMonth } from './date-picker';

const texts = defineText({
  en: {
    chooseMonth: 'Choose month',
    previousYear: 'Previous year',
    nextYear: 'Next year',
    thisMonth: 'This month',
    jumpPlaceholder: 'YYYY-MM',
  },
  he: {
    chooseMonth: 'בחירת חודש',
    previousYear: 'השנה הקודמת',
    nextYear: 'השנה הבאה',
    thisMonth: 'החודש',
    jumpPlaceholder: 'MM/YYYY',
  },
});

const locales: Record<Language, string> = { en: 'en-US', he: 'he-IL' };

function shortMonths(language: Language): readonly string[] {
  const formatter = new Intl.DateTimeFormat(locales[language], {
    month: 'short',
    timeZone: 'UTC',
  });
  return Array.from({ length: 12 }, (_, index) =>
    formatter.format(new Date(Date.UTC(2026, index, 1))),
  );
}

const monthLabels: Record<Language, readonly string[]> = {
  en: shortMonths('en'),
  he: shortMonths('he'),
};

interface MonthPickerProps {
  month: Month;
  min?: Month;
  max?: Month;
  /** `instant` when a key did it. */
  onPick: (month: Month, instant: boolean) => void;
  /** Text already typed on the button that opened it. */
  typed?: string;
  jumpRef?: RefObject<HTMLInputElement | null>;
}

/** Inside a popover: a year of months, and a field to type one. It starts anew each time it opens. */
export function MonthPicker({ month, min, max, onPick, typed = '', jumpRef }: MonthPickerProps) {
  const text = useText(texts);
  const names = monthLabels[useLanguage()];
  const currentMonth = thisMonth();
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const [jump, setJump] = useState(typed);
  const [jumpInvalid, setJumpInvalid] = useState(false);

  const isDisabled = (candidate: Month) =>
    Boolean((min && candidate < min) || (max && candidate > max));

  function submitJump() {
    const trimmed = jump.trim();
    if (!trimmed) return;
    const parsed = parseTypedMonth(trimmed);
    if (parsed && !isDisabled(parsed)) {
      onPick(parsed, true);
      return;
    }
    const lower = trimmed.toLowerCase();
    const matchedIndex = names.findIndex((name) => name.toLowerCase().startsWith(lower));
    if (matchedIndex !== -1) {
      const candidate = `${year}-${String(matchedIndex + 1).padStart(2, '0')}`;
      if (!isDisabled(candidate)) {
        onPick(candidate, true);
        return;
      }
    }
    setJumpInvalid(true);
  }

  return (
    <>
      <div className="mb-2.5 flex items-center justify-between gap-1">
        <IconButton
          label={text.previousYear}
          tooltip={false}
          onClick={() => setYear((current) => current - 1)}
        >
          <ChevronLeft size={15} className="rtl:rotate-180" />
        </IconButton>
        <span className="text-body font-[600] text-ink tabular-nums">{year}</span>
        <IconButton
          label={text.nextYear}
          tooltip={false}
          onClick={() => setYear((current) => current + 1)}
        >
          <ChevronRight size={15} className="rtl:rotate-180" />
        </IconButton>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {names.map((name, index) => {
          const candidate = `${year}-${String(index + 1).padStart(2, '0')}`;
          const selected = candidate === month;
          const isCurrent = candidate === currentMonth;
          const itemDisabled = isDisabled(candidate);
          return (
            <button
              key={candidate}
              type="button"
              disabled={itemDisabled}
              aria-pressed={selected}
              onClick={(event) => onPick(candidate, event.detail === 0)}
              className={cn(
                'relative h-8 rounded-small px-2 text-body font-medium press-scale focus-ring',
                selected ? 'bg-ink font-[550] text-on-ink' : 'text-ink hover:bg-fill',
                itemDisabled && 'opacity-35',
              )}
            >
              {name}
              {isCurrent && !selected && (
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-1 mx-auto size-1 rounded-full bg-accent"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-line pt-2.5">
        <input
          ref={jumpRef}
          // The next digit is already on its way.
          autoFocus={typed !== ''}
          type="text"
          dir="ltr"
          aria-label={text.chooseMonth}
          aria-invalid={jumpInvalid || undefined}
          placeholder={text.jumpPlaceholder}
          value={jump}
          onChange={(event) => {
            setJump(event.target.value);
            setJumpInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submitJump();
            }
          }}
          className={cn(
            'h-7 min-w-0 grow px-2 text-small tabular-nums select-text control-field placeholder:text-faint rtl:text-end',
            // For the keyboard: a digit on the title or Tab brings it out.
            !jump && 'not-focus:sr-only',
          )}
        />
        <button
          type="button"
          disabled={isDisabled(currentMonth)}
          onClick={(event) => onPick(currentMonth, event.detail === 0)}
          className="h-7 shrink-0 rounded-small px-2 text-small font-medium text-muted press-scale hover:bg-hover hover:text-ink focus-ring disabled:opacity-35"
        >
          {text.thisMonth}
        </button>
      </div>
    </>
  );
}
