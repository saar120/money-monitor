import { Popover as BasePopover } from '@base-ui/react/popover';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useFormat } from '@/i18n/format';
import { useLanguage, type Language } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { thisMonth, type Month } from '@/lib/month';
import { IconButton } from './IconButton';
import { parseTypedMonth } from './date-picker';
import { popupClass } from './popup';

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

const triggerLooks = {
  field: 'h-8 px-2.5 text-body control-field data-popup-open:bg-selected',
  quiet:
    'h-8 px-2.5 rounded-control text-body font-medium text-ink row-hover focus-ring data-popup-open:bg-selected',
  title:
    'h-8 px-2 rounded-control text-title text-ink row-hover focus-ring data-popup-open:bg-selected',
};

interface MonthMenuProps {
  month: Month;
  onChange: (month: Month) => void;
  min?: Month;
  max?: Month;
  look?: keyof typeof triggerLooks;
  label?: string;
  disabled?: boolean;
  className?: string;
}

/** Month picker with its own popover, year stepper, localized Hebrew/English names, and typed jump. */
export function MonthMenu({
  month,
  onChange,
  min,
  max,
  look = 'field',
  label,
  disabled = false,
  className,
}: MonthMenuProps) {
  const text = useText(texts);
  const format = useFormat();
  const language = useLanguage();
  const currentMonth = thisMonth();

  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const [jump, setJump] = useState('');
  const [jumpInvalid, setJumpInvalid] = useState(false);

  const names = monthLabels[language];

  function isDisabled(candidate: Month): boolean {
    if (min && candidate < min) return true;
    if (max && candidate > max) return true;
    return false;
  }

  function pick(candidate: Month) {
    if (isDisabled(candidate)) return;
    onChange(candidate);
    setJump('');
    setJumpInvalid(false);
    setOpen(false);
  }

  function submitJump() {
    const trimmed = jump.trim();
    if (!trimmed) return;
    const parsed = parseTypedMonth(trimmed);
    if (parsed && !isDisabled(parsed)) {
      pick(parsed);
      return;
    }
    const lower = trimmed.toLowerCase();
    const matchedIndex = names.findIndex((name) => name.toLowerCase().startsWith(lower));
    if (matchedIndex !== -1) {
      const candidate = `${year}-${String(matchedIndex + 1).padStart(2, '0')}`;
      if (!isDisabled(candidate)) {
        pick(candidate);
        return;
      }
    }
    setJumpInvalid(true);
  }

  return (
    <BasePopover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setYear(Number(month.slice(0, 4)));
          setJump('');
          setJumpInvalid(false);
        }
        setOpen(next);
      }}
    >
      <BasePopover.Trigger
        disabled={disabled}
        aria-label={label ?? text.chooseMonth}
        className={cn(
          'inline-flex items-center justify-between gap-2 whitespace-nowrap',
          triggerLooks[look],
          className,
        )}
      >
        <span>{format.month(month)}</span>
        <ChevronDown size={14} aria-hidden className="shrink-0 text-muted" />
      </BasePopover.Trigger>

      <BasePopover.Portal>
        <BasePopover.Positioner side="bottom" align="start" sideOffset={6} className="z-30">
          <BasePopover.Popup className={cn(popupClass, 'w-64 p-3')}>
            <BasePopover.Title className="sr-only">{label ?? text.chooseMonth}</BasePopover.Title>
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
                    onClick={() => pick(candidate)}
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

            <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2.5">
              <input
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
                className="h-7 min-w-0 grow px-2 text-small tabular-nums select-text control-field placeholder:text-faint rtl:text-end"
              />
              <button
                type="button"
                disabled={isDisabled(currentMonth)}
                onClick={() => pick(currentMonth)}
                className="h-7 shrink-0 rounded-small px-2 text-small font-medium text-muted press-scale hover:bg-hover hover:text-ink focus-ring disabled:opacity-35"
              >
                {text.thisMonth}
              </button>
            </div>
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
