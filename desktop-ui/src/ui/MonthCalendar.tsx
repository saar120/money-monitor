import { Check, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { calendarLayout } from '@/lib/calendar';
import { cn } from '@/lib/cn';
import { shiftMonth, type Month } from '@/lib/month';
import { IconButton } from './IconButton';

/** Damped spring `pop` (stiffness 520, damping 26) as a CSS `linear()` curve. */
const popEasing =
  'linear(0, 0.0407, 0.1434, 0.282, 0.4354, 0.5875, 0.7269, 0.8466, 0.9432, 1.0159, 1.0662, 1.0967, 1.1109, 1.1124, 1.1048, 1.0913, 1.0748, 1.0573, 1.0405, 1.0255, 1.0129, 1.003, 0.9958, 0.991, 0.9883, 0.9873, 0.9875, 0.9887, 0.9904, 0.9923, 0.9942, 0.9961, 1)';
const popDuration = 425;

const texts = defineText({
  en: { previous: 'Previous month', next: 'Next month' },
  he: { previous: 'החודש הקודם', next: 'החודש הבא' },
});

export interface CalendarDayMark {
  /** One or more mark nodes rendered on this day (2 are stacked; extras show a `+N` counter). */
  nodes: readonly ReactNode[];
  /** Explicit extra count beyond the visible marks (defaults to `max(0, nodes.length - 2)`). */
  extraCount?: number;
  /** Every charge on this day is done/paid: shows a positive check in the day chip. */
  done?: boolean;
  /** Something expected on this day has not come: shows a warning clock in the day chip. */
  late?: boolean;
  /** Accessible summary appended to the day's label. */
  label?: string;
}

export interface MonthCalendarProps {
  month: Month;
  /** Today's ISO date `YYYY-MM-DD`. */
  today?: string;
  /** Marks per day of month (`1..31`). */
  marks?: Readonly<Record<number, CalendarDayMark>>;
  /** Selected day of month (`1..31`). */
  selectedDay?: number | null;
  onSelect?: (day: number | null) => void;
  /** Fires immediately on press; `meta.instant` is true for keyboard turns. */
  onMonthChange?: (month: Month, meta: { instant: boolean }) => void;
  minMonth?: Month;
  maxMonth?: Month;
  className?: string;
}

interface GhostSnapshot {
  clone: HTMLElement;
  x: number;
  y: number;
  fromTransform: string;
  fromOpacity: string;
}

interface PendingTurn {
  fromMonth: Month;
  toMonth: Month;
  instant: boolean;
  ghosts: GhostSnapshot[];
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * One clean object card showing a month's days and stickers.
 * No rings, no page edges, no page flip: only the stickers, numbers and month name move.
 */
export function MonthCalendar({
  month,
  today,
  marks,
  selectedDay = null,
  onSelect,
  onMonthChange,
  minMonth,
  maxMonth,
  className,
}: MonthCalendarProps) {
  const format = useFormat();
  const language = useLanguage();
  const text = useText(texts);
  const direction = language === 'he' ? 'rtl' : 'ltr';

  const gridRef = useRef<HTMLDivElement>(null);
  const ghostsRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLDivElement>(null);
  const pendingTurnRef = useRef<PendingTurn | null>(null);
  const prevMonthRef = useRef<Month>(month);
  const focusDayAfterTurnRef = useRef<number | null>(null);

  const [size, setSize] = useState({ width: 580, height: 392 });
  const [focusedDay, setFocusedDay] = useState<number>(1);

  useEffect(() => {
    const node = gridRef.current;
    if (!node) return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const layout = calendarLayout({
    month,
    width: size.width,
    height: size.height,
    direction,
    padding: { top: 32, bottom: 8, inline: 4 },
  });

  const canPrev = !minMonth || month > minMonth;
  const canNext = !maxMonth || month < maxMonth;
  const { month: monthName, year } = format.monthParts(month);
  const weekdayLabels = format.weekdaysShort();

  const todayInMonth = today && today.slice(0, 7) === month ? Number(today.slice(8, 10)) : null;
  const activeTabDay =
    selectedDay && selectedDay <= layout.daysInMonth
      ? selectedDay
      : focusedDay <= layout.daysInMonth
        ? focusedDay
        : (todayInMonth ?? 1);

  function captureLiveMarks(): GhostSnapshot[] {
    const grid = gridRef.current;
    if (!grid) return [];
    const items = grid.querySelectorAll<HTMLElement>('[data-cal-mark]');
    const snapshots: GhostSnapshot[] = [];
    for (const element of items) {
      const computed = getComputedStyle(element);
      // Skip marks that had not yet begun appearing during a rapid click burst.
      if (Number(computed.opacity) < 0.05) continue;
      const anchor = element.closest<HTMLElement>('[data-cal-anchor]');
      if (!anchor) continue;
      const clone = element.cloneNode(true) as HTMLElement;
      clone.removeAttribute('data-cal-mark');
      snapshots.push({
        clone,
        x: Number(anchor.dataset.x ?? '0'),
        y: Number(anchor.dataset.y ?? '0'),
        fromTransform: computed.transform === 'none' ? 'none' : computed.transform,
        fromOpacity: computed.opacity,
      });
    }
    return snapshots;
  }

  function requestMonth(target: Month, instant: boolean) {
    if (target === month) return;
    if (minMonth && target < minMonth) return;
    if (maxMonth && target > maxMonth) return;
    const still = instant || prefersReducedMotion();
    pendingTurnRef.current = {
      fromMonth: month,
      toMonth: target,
      instant: still,
      ghosts: still ? [] : captureLiveMarks(),
    };
    onMonthChange?.(target, { instant });
  }

  useLayoutEffect(() => {
    const previous = prevMonthRef.current;
    prevMonthRef.current = month;

    const focusTarget = focusDayAfterTurnRef.current;
    if (focusTarget !== null) {
      focusDayAfterTurnRef.current = null;
      const clamped = Math.max(1, Math.min(layout.daysInMonth, focusTarget));
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${clamped}"]`)?.focus();
    }

    if (previous === month) return;

    const pending = pendingTurnRef.current;
    pendingTurnRef.current = null;

    const ghostHost = ghostsRef.current;
    const grid = gridRef.current;
    const heading = headingRef.current;

    // Always clear previous ghosts so rapid turns never leave stray marks behind.
    if (ghostHost) {
      for (const child of Array.from(ghostHost.children)) {
        for (const animation of child.getAnimations({ subtree: true })) animation.cancel();
      }
      ghostHost.replaceChildren();
    }

    const still = (pending?.instant ?? false) || prefersReducedMotion();
    if (still || !grid) return;

    const chronologicalDir = month > previous ? 1 : -1;
    const visualDir = chronologicalDir * (direction === 'rtl' ? -1 : 1);

    // 1. Outgoing marks fly 18px towards the old side, scale 0.7 and fade over 110ms.
    if (ghostHost && pending?.ghosts.length) {
      for (const snap of pending.ghosts) {
        const wrapper = document.createElement('div');
        wrapper.style.position = 'absolute';
        wrapper.style.left = `${snap.x}px`;
        wrapper.style.top = `${snap.y}px`;
        wrapper.style.transform = 'translate(-50%, -50%)';
        wrapper.style.pointerEvents = 'none';
        wrapper.appendChild(snap.clone);
        ghostHost.appendChild(wrapper);

        const anim = snap.clone.animate(
          [
            { transform: snap.fromTransform, opacity: snap.fromOpacity },
            { transform: `translateX(${-18 * visualDir}px) scale(0.7)`, opacity: '0' },
          ],
          { duration: 110, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
        );
        void anim.finished.then(
          () => wrapper.remove(),
          () => wrapper.remove(),
        );
      }
    }

    // 2. Incoming marks pop in from the new side in date order (first at 20ms, all started by 120ms).
    const incoming = Array.from(grid.querySelectorAll<HTMLElement>('[data-cal-mark]'));
    if (chronologicalDir < 0) incoming.reverse();
    const step = Math.min(12, 100 / Math.max(1, incoming.length));
    incoming.forEach((markEl, index) => {
      const delay = 20 + index * step;
      markEl.animate(
        [
          { transform: `translateX(${22 * visualDir}px) scale(0.55) rotate(${8 * visualDir}deg)` },
          { transform: 'none' },
        ],
        { duration: popDuration, easing: popEasing, delay, fill: 'backwards' },
      );
      markEl.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 90,
        delay,
        fill: 'backwards',
      });
    });

    // 3. Plain day numbers fade from 0.3 to 1 over 140ms.
    for (const num of grid.querySelectorAll<HTMLElement>('[data-cal-num]')) {
      num.animate([{ opacity: 0.3 }, { opacity: 1 }], {
        duration: 140,
        easing: 'ease-out',
      });
    }

    // 4. Month heading slides 10px over 180ms.
    heading?.animate(
      [
        { opacity: 0, transform: `translateX(${10 * visualDir}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [month, direction, layout.daysInMonth]);

  function focusDay(day: number) {
    setFocusedDay(day);
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus();
  }

  function handleDayKeyDown(day: number, event: KeyboardEvent<HTMLButtonElement>) {
    const stepRight = direction === 'rtl' ? -1 : 1;
    let delta: number | null = null;
    if (event.key === 'ArrowRight') delta = stepRight;
    else if (event.key === 'ArrowLeft') delta = -stepRight;
    else if (event.key === 'ArrowDown') delta = 7;
    else if (event.key === 'ArrowUp') delta = -7;
    else if (event.key === 'Home') {
      event.preventDefault();
      const cell = layout.days.get(day);
      if (cell) focusDay(Math.max(1, day - cell.weekday));
      return;
    } else if (event.key === 'End') {
      event.preventDefault();
      const cell = layout.days.get(day);
      if (cell) focusDay(Math.min(layout.daysInMonth, day + (6 - cell.weekday)));
      return;
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      if (canPrev) {
        focusDayAfterTurnRef.current = day;
        requestMonth(shiftMonth(month, -1), true);
      }
      return;
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      if (canNext) {
        focusDayAfterTurnRef.current = day;
        requestMonth(shiftMonth(month, 1), true);
      }
      return;
    } else if (event.key === 'Escape' && selectedDay !== null) {
      event.preventDefault();
      onSelect?.(null);
      return;
    }

    if (delta === null) return;
    event.preventDefault();
    const nextDay = day + delta;
    if (nextDay >= 1 && nextDay <= layout.daysInMonth) {
      focusDay(nextDay);
    } else if (nextDay < 1 && canPrev) {
      const prev = shiftMonth(month, -1);
      const prevDays = calendarLayout({ month: prev, width: 100, height: 100 }).daysInMonth;
      focusDayAfterTurnRef.current = Math.max(1, prevDays + nextDay);
      requestMonth(prev, true);
    } else if (nextDay > layout.daysInMonth && canNext) {
      focusDayAfterTurnRef.current = nextDay - layout.daysInMonth;
      requestMonth(shiftMonth(month, 1), true);
    }
  }

  return (
    <div
      className={cn(
        'relative flex h-[460px] flex-col rounded-object bg-raised px-6 pt-5 pb-4 shadow-object',
        className,
      )}
    >
      <div className="flex h-8 shrink-0 items-center">
        <div
          ref={headingRef}
          data-cal-month={month}
          className="flex items-baseline gap-1.5 text-[19px]/[24px] font-[620] tracking-[-0.02em] text-ink"
        >
          <span>{monthName}</span>
          <span className="font-[450] text-faint">{year}</span>
        </div>
        <div className="ms-auto flex items-center gap-0.5">
          <IconButton
            label={text.previous}
            disabled={!canPrev}
            className="press-scale text-muted hover:text-ink"
            onClick={(event) => requestMonth(shiftMonth(month, -1), event.detail === 0)}
          >
            <ChevronLeft size={16} className="rtl:rotate-180" />
          </IconButton>
          <IconButton
            label={text.next}
            disabled={!canNext}
            className="press-scale text-muted hover:text-ink"
            onClick={(event) => requestMonth(shiftMonth(month, 1), event.detail === 0)}
          >
            <ChevronRight size={16} className="rtl:rotate-180" />
          </IconButton>
        </div>
      </div>

      <div
        ref={gridRef}
        role="grid"
        aria-label={format.month(month)}
        className="relative mt-2 min-h-0 flex-1 overflow-hidden"
      >
        {/* Weekday headers positioned directly from calendarLayout columns */}
        <div role="row" className="pointer-events-none">
          {layout.weekdays.map((slot) => (
            <span
              key={slot.weekday}
              role="columnheader"
              className="absolute top-0 -translate-x-1/2 text-center text-[11.5px]/[24px] font-medium text-faint"
              style={{ left: slot.x, width: layout.cellWidth }}
            >
              {weekdayLabels[slot.weekday]}
            </span>
          ))}
        </div>

        {/* Day cells */}
        {layout.cells.map((cell) => {
          const dayMark = cell.inMonth ? marks?.[cell.day] : undefined;
          const hasMarks = Boolean(dayMark && dayMark.nodes.length > 0);
          const isToday = cell.inMonth && cell.date === today;
          const isSelected = cell.inMonth && selectedDay === cell.day;
          const visibleNodes = dayMark ? dayMark.nodes.slice(0, 2) : [];
          const extra = dayMark ? (dayMark.extraCount ?? Math.max(0, dayMark.nodes.length - 2)) : 0;
          const isPair = visibleNodes.length > 1;

          if (!cell.inMonth) {
            return (
              <div
                key={`${month}-${cell.date}`}
                aria-hidden="true"
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 grid place-items-center text-[15px] font-medium tabular-nums text-ghost opacity-55"
                style={{
                  left: cell.x,
                  top: cell.y,
                  width: layout.cellWidth,
                  height: layout.cellHeight,
                }}
              >
                <span data-cal-num="">{cell.day}</span>
              </div>
            );
          }

          const dayLabel = dayMark?.label
            ? `${format.date(cell.date, { year: true })}, ${dayMark.label}`
            : format.date(cell.date, { year: true });

          return (
            <div
              key={`${month}-${cell.date}`}
              data-cal-anchor=""
              data-x={cell.x}
              data-y={cell.y}
              className="absolute -translate-x-1/2 -translate-y-1/2 grid place-items-center"
              style={{
                left: cell.x,
                top: cell.y,
                width: layout.cellWidth,
                height: layout.cellHeight,
              }}
            >
              <button
                type="button"
                data-day={cell.day}
                tabIndex={cell.day === activeTabDay ? 0 : -1}
                aria-label={dayLabel}
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                onFocus={() => setFocusedDay(cell.day)}
                onKeyDown={(event) => handleDayKeyDown(cell.day, event)}
                onClick={() => onSelect?.(isSelected ? null : cell.day)}
                className={cn(
                  'group relative grid place-items-center rounded-[16px] focus-ring transition-colors duration-120',
                  isSelected ? 'bg-fill' : 'hover:bg-hover',
                )}
                style={{
                  width: Math.min(layout.cellWidth - 4, 74 * layout.markScale),
                  height: Math.min(layout.cellHeight - 2, 68 * layout.markScale),
                }}
              >
                {hasMarks ? (
                  <span
                    data-cal-mark=""
                    data-day-mark={cell.day}
                    className="relative inline-flex items-center justify-center"
                  >
                    <span
                      className={cn(
                        'relative inline-flex items-center transition-transform duration-300 ease-(--mark-pop) motion-reduce:transition-none',
                        isSelected
                          ? '[&_.mark]:rotate-0!'
                          : 'group-hover:-translate-y-[3px] group-active:scale-95',
                      )}
                      style={
                        {
                          '--ring': 'var(--raised)',
                          transform: `scale(${layout.markScale})`,
                        } as React.CSSProperties
                      }
                    >
                      {isPair ? (
                        <span className="mark-fan">
                          {visibleNodes.map((node, index) => (
                            <Fragment key={index}>{node}</Fragment>
                          ))}
                        </span>
                      ) : (
                        visibleNodes[0]
                      )}
                    </span>
                    <span
                      className={cn(
                        'pointer-events-none absolute -bottom-2 -end-2.5 flex h-4 min-w-4 items-center justify-center gap-0.5 rounded-[9px] px-[5px] text-[11px]/[16px] font-semibold tabular-nums',
                        isToday ? 'bg-ink text-on-ink' : 'bg-raised text-ink',
                      )}
                    >
                      {dayMark?.done && (
                        <Check
                          size={10}
                          strokeWidth={3.5}
                          className={isToday ? 'text-on-ink' : 'text-positive'}
                        />
                      )}
                      {dayMark?.late && (
                        <Clock size={10} strokeWidth={3} className="text-warning" />
                      )}
                      <span>{cell.day}</span>
                      {extra > 0 && (
                        <span
                          dir="ltr"
                          className={cn(
                            'text-[10px] font-medium',
                            isToday ? 'opacity-75' : 'text-faint',
                          )}
                        >
                          +{extra}
                        </span>
                      )}
                    </span>
                  </span>
                ) : (
                  <span
                    data-cal-num=""
                    className={cn(
                      'grid place-items-center text-[15px] font-medium tabular-nums',
                      isToday
                        ? 'size-[34px] rounded-full bg-ink font-semibold text-on-ink'
                        : 'text-ink',
                    )}
                  >
                    {cell.day}
                  </span>
                )}
              </button>
            </div>
          );
        })}

        {/* Ghost overlay for outgoing marks during month turns */}
        <div
          ref={ghostsRef}
          aria-hidden="true"
          data-cal-ghosts=""
          className="pointer-events-none absolute inset-0"
        />
      </div>
    </div>
  );
}
