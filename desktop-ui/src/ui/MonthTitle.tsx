import { Popover as BasePopover } from '@base-ui/react/popover';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { shiftMonth, type Month } from '@/lib/month';
import { outEasing } from '@/lib/motion';
import { IconButton } from './IconButton';
import { MonthPicker } from './MonthPicker';
import { popupClass } from './popup';

const texts = defineText({
  en: {
    chooseMonth: 'Choose month',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
  },
  he: {
    chooseMonth: 'בחירת חודש',
    previousMonth: 'החודש הקודם',
    nextMonth: 'החודש הבא',
  },
});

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

  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');

  const labelRef = useRef<HTMLSpanElement>(null);
  const jumpRef = useRef<HTMLInputElement>(null);
  const prevMonthRef = useRef<Month>(month);
  const nextInstantRef = useRef(false);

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
    commit(candidate, instant);
    setOpen(false);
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
      { duration: 180, easing: outEasing },
    );
  }, [month, isRtl]);

  return (
    <div className="inline-flex items-center gap-0.5">
      <BasePopover.Root
        open={open}
        onOpenChange={(next) => {
          setTyped('');
          setOpen(next);
        }}
      >
        <BasePopover.Trigger
          aria-label={`${format.month(month)}, ${text.chooseMonth}`}
          onKeyDown={(event) => {
            if (!open && /^[0-9]$/.test(event.key) && !event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              setTyped(event.key);
              setOpen(true);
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
            <BasePopover.Popup
              initialFocus={typed ? jumpRef : true}
              className={cn(popupClass, 'w-64 p-3')}
            >
              <BasePopover.Title className="sr-only">{text.chooseMonth}</BasePopover.Title>
              <MonthPicker
                month={month}
                min={min}
                max={max}
                onPick={pick}
                typed={typed}
                jumpRef={jumpRef}
              />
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
