import { Popover as BasePopover } from '@base-ui/react/popover';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useFormat } from '@/i18n/format';
import { useLanguage, type Language } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { shiftMonth, thisMonth, type Month } from '@/lib/month';
import { IconButton } from './IconButton';
import { parseTypedMonth } from './date-picker';
import { popupClass } from './popup';

const texts = defineText({
  en: {
    chooseMonth: 'Choose month',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    previousYear: 'Previous year',
    nextYear: 'Next year',
    thisMonth: 'This month',
    jumpPlaceholder: 'YYYY-MM',
  },
  he: {
    chooseMonth: 'בחירת חודש',
    previousMonth: 'החודש הקודם',
    nextMonth: 'החודש הבא',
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

function isArrowTargetBlocked(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(
    target.closest(
      '[role="grid"],[role="slider"],[role="listbox"],[role="menu"],[role="menubar"],[role="dialog"],[role="tablist"],[role="radiogroup"],[role="combobox"]',
    ),
  );
}

export interface MonthTitleProps {
  month: Month;
  min?: Month;
  max?: Month;
  /** `instant` when a key did it: those changes show without motion. */
  onChange: (month: Month, instant: boolean) => void;
}

/** Month heading for the page header: clickable month picker, ‹ › steppers, and ← → shortcuts. */
export function MonthTitle({ month, min, max, onChange }: MonthTitleProps) {
  const text = useText(texts);
  const format = useFormat();
  const language = useLanguage();
  const isRtl = language === 'he';
  const currentMonth = thisMonth();

  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const [jump, setJump] = useState('');
  const [jumpInvalid, setJumpInvalid] = useState(false);

  const labelRef = useRef<HTMLSpanElement>(null);
  const jumpInputRef = useRef<HTMLInputElement>(null);
  const prevMonthRef = useRef<Month>(month);
  const nextInstantRef = useRef(false);

  const names = monthLabels[language];
  const prevMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);

  function isDisabled(candidate: Month): boolean {
    if (min && candidate < min) return true;
    if (max && candidate > max) return true;
    return false;
  }

  const canGoPrev = !isDisabled(prevMonth);
  const canGoNext = !isDisabled(nextMonth);

  function commit(candidate: Month, instant: boolean) {
    if (candidate === month || isDisabled(candidate)) return;
    nextInstantRef.current = instant;
    onChange(candidate, instant);
  }

  function pick(candidate: Month, instant: boolean) {
    if (isDisabled(candidate)) return;
    commit(candidate, instant);
    setJump('');
    setJumpInvalid(false);
    setOpen(false);
  }

  function submitJump() {
    const trimmed = jump.trim();
    if (!trimmed) return;
    const parsed = parseTypedMonth(trimmed);
    if (parsed && !isDisabled(parsed)) {
      pick(parsed, true);
      return;
    }
    const lower = trimmed.toLowerCase();
    const matchedIndex = names.findIndex((name) => name.toLowerCase().startsWith(lower));
    if (matchedIndex !== -1) {
      const candidate = `${year}-${String(matchedIndex + 1).padStart(2, '0')}`;
      if (!isDisabled(candidate)) {
        pick(candidate, true);
        return;
      }
    }
    setJumpInvalid(true);
  }

  const onArrowKey = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (open || isArrowTargetBlocked(event.target)) return;
    const forward = isRtl ? event.key === 'ArrowLeft' : event.key === 'ArrowRight';
    const targetMonth = forward ? nextMonth : prevMonth;
    if (isDisabled(targetMonth)) return;
    event.preventDefault();
    commit(targetMonth, true);
  });

  useEffect(() => {
    window.addEventListener('keydown', onArrowKey);
    return () => window.removeEventListener('keydown', onArrowKey);
  }, []);

  useLayoutEffect(() => {
    const previous = prevMonthRef.current;
    prevMonthRef.current = month;
    const instant = nextInstantRef.current;
    nextInstantRef.current = false;

    const el = labelRef.current;
    if (!el || previous === month || instant) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    for (const anim of el.getAnimations()) anim.cancel();
    const forward = month > previous;
    const offset = (forward ? 10 : -10) * (isRtl ? -1 : 1);
    el.animate(
      [
        { opacity: 0.35, transform: `translateX(${offset}px)` },
        { opacity: 1, transform: 'translateX(0px)' },
      ],
      { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [month, isRtl]);

  return (
    <div className="inline-flex items-center gap-0.5">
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
          aria-label={`${format.month(month)}, ${text.chooseMonth}`}
          onKeyDown={(event) => {
            if (!open && /^[0-9]$/.test(event.key) && !event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              setYear(Number(month.slice(0, 4)));
              setJump(event.key);
              setJumpInvalid(false);
              setOpen(true);
              queueMicrotask(() => jumpInputRef.current?.focus());
            }
          }}
          className="inline-flex h-7 -ms-1.5 items-center rounded-small px-1.5 text-title text-ink row-hover focus-ring data-popup-open:bg-selected"
        >
          <span ref={labelRef} className="inline-block whitespace-nowrap">
            {format.month(month)}
          </span>
        </BasePopover.Trigger>

        <BasePopover.Portal>
          <BasePopover.Positioner side="bottom" align="start" sideOffset={6} className="z-30">
            <BasePopover.Popup className={cn(popupClass, 'w-64 p-3')}>
              <BasePopover.Title className="sr-only">{text.chooseMonth}</BasePopover.Title>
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
                      onClick={(event) => pick(candidate, event.detail === 0)}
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
                  ref={jumpInputRef}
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
                  onClick={(event) => pick(currentMonth, event.detail === 0)}
                  className="h-7 shrink-0 rounded-small px-2 text-small font-medium text-muted press-scale hover:bg-hover hover:text-ink focus-ring disabled:opacity-35"
                >
                  {text.thisMonth}
                </button>
              </div>
            </BasePopover.Popup>
          </BasePopover.Positioner>
        </BasePopover.Portal>
      </BasePopover.Root>

      <div className="ms-1 inline-flex items-center">
        <IconButton
          label={text.previousMonth}
          disabled={!canGoPrev}
          onClick={(event) => commit(prevMonth, event.detail === 0)}
          className="size-7 text-muted hover:text-ink"
        >
          <ChevronLeft size={15} className="rtl:rotate-180" />
        </IconButton>
        <IconButton
          label={text.nextMonth}
          disabled={!canGoNext}
          onClick={(event) => commit(nextMonth, event.detail === 0)}
          className="size-7 text-muted hover:text-ink"
        >
          <ChevronRight size={15} className="rtl:rotate-180" />
        </IconButton>
      </div>
    </div>
  );
}
