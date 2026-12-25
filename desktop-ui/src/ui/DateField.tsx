import { Popover as BasePopover } from '@base-ui/react/popover';
import { todayInIsrael } from '@shared/dates';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { shiftMonth, thisMonth } from '@/lib/month';
import { Button } from './Button';
import { IconButton } from './IconButton';
import {
  addDaysIso,
  buildMonthGrid,
  isDateDisabled,
  parseTypedDate,
  showDate,
} from './date-picker';
import { popupClass } from './popup';

const texts = defineText({
  en: {
    openCalendar: 'Choose date',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    today: 'Today',
    clear: 'Clear',
    placeholder: 'DD/MM/YYYY',
    weekdays: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
  },
  he: {
    openCalendar: 'בחירת תאריך',
    previousMonth: 'החודש הקודם',
    nextMonth: 'החודש הבא',
    today: 'היום',
    clear: 'ניקוי',
    placeholder: 'DD/MM/YYYY',
    weekdays: ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'],
  },
});

interface DateFieldProps {
  /** ISO date `YYYY-MM-DD`, or empty string when unset. */
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  label?: string;
  placeholder?: string;
  clearable?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/**
 * Date field with direct typing (`DD/MM/YYYY` or `YYYY-MM-DD`) and its own Sunday-first popover
 * calendar in English and Hebrew.
 */
export function DateField({
  value,
  onChange,
  min,
  max,
  label,
  placeholder,
  clearable = true,
  invalid = false,
  disabled = false,
  id,
  className,
}: DateFieldProps) {
  const text = useText(texts);
  const format = useFormat();
  const isRtl = useLanguage() === 'he';
  const today = todayInIsrael();

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [typedError, setTypedError] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => (value ? value.slice(0, 7) : thisMonth()));

  const displayed = draft ?? showDate(value);
  const cells = buildMonthGrid(viewMonth);

  function commitDraft() {
    if (draft === null) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(null);
      setTypedError(false);
      if (clearable && value !== '') onChange('');
      return;
    }
    const parsed = parseTypedDate(trimmed);
    if (parsed && !isDateDisabled(parsed, min, max)) {
      setDraft(null);
      setTypedError(false);
      setViewMonth(parsed.slice(0, 7));
      if (parsed !== value) onChange(parsed);
      return;
    }
    setTypedError(true);
  }

  function pickDate(iso: string) {
    if (isDateDisabled(iso, min, max)) return;
    setDraft(null);
    setTypedError(false);
    setViewMonth(iso.slice(0, 7));
    onChange(iso);
    setOpen(false);
  }

  function handleDayKeyDown(event: KeyboardEvent<HTMLButtonElement>, iso: string) {
    let delta: number | null = null;
    if (event.key === 'ArrowLeft') delta = isRtl ? 1 : -1;
    else if (event.key === 'ArrowRight') delta = isRtl ? -1 : 1;
    else if (event.key === 'ArrowUp') delta = -7;
    else if (event.key === 'ArrowDown') delta = 7;
    else if (event.key === 'PageUp') {
      event.preventDefault();
      setViewMonth(shiftMonth(viewMonth, -1));
      return;
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      setViewMonth(shiftMonth(viewMonth, 1));
      return;
    }
    if (delta === null) return;
    event.preventDefault();
    const targetIso = addDaysIso(iso, delta);
    if (targetIso.slice(0, 7) !== viewMonth) setViewMonth(targetIso.slice(0, 7));
    const grid = event.currentTarget.closest('[role="grid"]');
    queueMicrotask(() => {
      grid?.querySelector<HTMLButtonElement>(`button[data-date="${targetIso}"]`)?.focus();
    });
  }

  const isInvalid = invalid || typedError;

  return (
    <BasePopover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setViewMonth(value ? value.slice(0, 7) : thisMonth());
        setOpen(next);
      }}
    >
      <div
        data-invalid={isInvalid || undefined}
        data-disabled={disabled || undefined}
        className={cn('flex h-8 items-center gap-1 ps-2.5 pe-1 control-field', className)}
      >
        <input
          id={id}
          type="text"
          dir="ltr"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          aria-label={label}
          aria-invalid={isInvalid || undefined}
          placeholder={placeholder ?? text.placeholder}
          value={displayed}
          onChange={(event) => {
            setDraft(event.target.value);
            setTypedError(false);
          }}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitDraft();
            } else if (event.key === 'Escape' && draft !== null) {
              event.preventDefault();
              setDraft(null);
              setTypedError(false);
            } else if (event.key === 'ArrowDown' && !open && !disabled) {
              event.preventDefault();
              setViewMonth(value ? value.slice(0, 7) : thisMonth());
              setOpen(true);
            }
          }}
          className="h-full min-w-0 grow bg-transparent text-body text-ink outline-none tabular-nums select-text placeholder:text-faint rtl:text-end"
        />
        <BasePopover.Trigger
          disabled={disabled}
          aria-label={text.openCalendar}
          className="grid size-6 shrink-0 place-items-center rounded-small text-muted press-scale hover:bg-hover hover:text-ink focus-ring"
        >
          <Calendar size={14} aria-hidden />
        </BasePopover.Trigger>
      </div>

      <BasePopover.Portal>
        <BasePopover.Positioner side="bottom" align="start" sideOffset={6} className="z-30">
          <BasePopover.Popup className={cn(popupClass, 'w-[272px] p-3')}>
            <BasePopover.Title className="sr-only">{text.openCalendar}</BasePopover.Title>
            <div className="mb-2 flex items-center justify-between gap-1">
              <IconButton
                label={text.previousMonth}
                tooltip={false}
                onClick={() => setViewMonth(shiftMonth(viewMonth, -1))}
              >
                <ChevronLeft size={15} className="rtl:rotate-180" />
              </IconButton>
              <span className="text-body font-[600] text-ink">{format.month(viewMonth)}</span>
              <IconButton
                label={text.nextMonth}
                tooltip={false}
                onClick={() => setViewMonth(shiftMonth(viewMonth, 1))}
              >
                <ChevronRight size={15} className="rtl:rotate-180" />
              </IconButton>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center">
              {text.weekdays.map((weekday) => (
                <span key={weekday} className="py-1 text-micro text-faint">
                  {weekday}
                </span>
              ))}
            </div>

            <div
              role="grid"
              aria-label={format.month(viewMonth)}
              className="grid grid-cols-7 gap-0.5"
            >
              {Array.from({ length: cells.length / 7 }, (_, week) => (
                <div key={week} role="row" className="contents">
                  {cells.slice(week * 7, week * 7 + 7).map((cell) => {
                    const selected = cell.iso === value;
                    const isToday = cell.iso === today;
                    const dayDisabled = isDateDisabled(cell.iso, min, max);
                    return (
                      <div key={cell.iso} role="gridcell" aria-selected={selected}>
                        <button
                          type="button"
                          data-date={cell.iso}
                          disabled={dayDisabled}
                          aria-pressed={selected}
                          aria-current={isToday ? 'date' : undefined}
                          onClick={() => pickDate(cell.iso)}
                          onKeyDown={(event) => handleDayKeyDown(event, cell.iso)}
                          className={cn(
                            'relative grid size-8 place-items-center rounded-small text-body tabular-nums press-scale focus-ring',
                            selected
                              ? 'bg-ink font-[550] text-on-ink'
                              : cell.inMonth
                                ? 'text-ink hover:bg-fill'
                                : 'text-ghost hover:bg-hover',
                            dayDisabled && 'opacity-35',
                          )}
                        >
                          {cell.day}
                          {isToday && !selected && (
                            <span
                              aria-hidden
                              className="absolute bottom-1 size-1 rounded-full bg-accent"
                            />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2">
              <Button
                variant="quiet"
                disabled={isDateDisabled(today, min, max)}
                onClick={() => pickDate(today)}
              >
                {text.today}
              </Button>
              {clearable && value && (
                <Button
                  variant="quiet"
                  onClick={() => {
                    setDraft(null);
                    setTypedError(false);
                    onChange('');
                    setOpen(false);
                  }}
                >
                  {text.clear}
                </Button>
              )}
            </div>
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
