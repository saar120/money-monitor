import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
} from 'react';
import { MerchantMark } from '@/domain/MerchantMark';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { calendarLayout } from '@/lib/calendar';
import { cn } from '@/lib/cn';
import { shiftMonth, type Month } from '@/lib/month';
import { ObjectCard } from '@/ui/ObjectCard';
import { SegmentedControl } from '@/ui/SegmentedControl';
import './board.css';
import type { HomeDayMark, HomeModelState } from './model';
import { buildPaceGeometry } from './pace';
import { PaceLine } from './PaceLine';
import type { HomeBoardView } from './board-view';
import { homeTexts } from './texts';

const popEasing =
  'linear(0, 0.0407, 0.1434, 0.282, 0.4354, 0.5875, 0.7269, 0.8466, 0.9432, 1.0159, 1.0662, 1.0967, 1.1109, 1.1124, 1.1048, 1.0913, 1.0748, 1.0573, 1.0405, 1.0255, 1.0129, 1.003, 0.9958, 0.991, 0.9883, 0.9873, 0.9875, 0.9887, 0.9904, 0.9923, 0.9942, 0.9961, 1)';
const popDuration = 425;

export interface MonthBoardHandle {
  prepareMonthTurn(instant: boolean): void;
}

export interface MonthBoardProps {
  ref?: Ref<MonthBoardHandle>;
  state: HomeModelState;
  today: string;
  view: HomeBoardView;
  onViewChange: (view: HomeBoardView, instant: boolean) => void;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onOpenDay: (date: string) => void;
  onMonthChange: (month: Month, instant: boolean) => void;
  scrubDay: number | null;
  onScrubDay: (day: number | null) => void;
  /** Explicit pixel height driven by the page layout (at least 400). */
  cardHeight: number;
  /** Explicit pixel width driven by the page layout (at most 1.55 * cardHeight). */
  cardWidth: number;
}

interface GhostSnapshot {
  clone: HTMLElement;
  x: number;
  y: number;
  fromTransform: string;
  fromOpacity: string;
}

interface PendingTurn {
  instant: boolean;
  ghosts: GhostSnapshot[];
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Home's signature card: one set of marks living at two coordinates (`--cx/--cy` on the calendar,
 * `--px/--py` on the pace line). Pure CSS spring transitions make Calendar <-> Pace interruptible
 * with zero per-frame React state.
 */
export function MonthBoard({
  ref,
  state,
  today,
  view,
  onViewChange,
  selectedDay,
  onSelectDay,
  onOpenDay,
  onMonthChange,
  scrubDay,
  onScrubDay,
  cardHeight,
  cardWidth,
}: MonthBoardProps) {
  const format = useFormat();
  const language = useLanguage();
  const text = useText(homeTexts);
  const direction = language === 'he' ? 'rtl' : 'ltr';

  const cardRef = useRef<HTMLDivElement>(null);
  const ghostsRef = useRef<HTMLDivElement>(null);
  const pendingTurnRef = useRef<PendingTurn | null>(null);
  const prevMonthRef = useRef<Month>(state.month);
  const lastToggleKeyboardRef = useRef(false);

  const [cutTransitions, setCutTransitions] = useState(false);
  const [measured, setMeasured] = useState({ width: cardWidth, height: cardHeight });
  const [focusedDay, setFocusedDay] = useState<number>(selectedDay);

  useEffect(() => {
    const node = cardRef.current;
    if (!node) return;
    const sync = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setMeasured({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const width = measured.width > 0 ? measured.width : cardWidth;
  const height = measured.height > 0 ? measured.height : cardHeight;

  const calLayout = calendarLayout({
    month: state.month,
    width,
    height,
    direction,
    padding: { top: 56, bottom: 20, inline: 18 },
  });

  const paceGeometry = buildPaceGeometry({
    width,
    height,
    daysTotal: state.daysTotal,
    heroMode: state.heroMode,
    planned: state.budgetsLeft.planned,
    series: state.paceSeries,
    prevSeries: state.prevPaceSeries,
    marks: state.dayMarks,
  });

  const marksByDay = new Map<number, HomeDayMark>();
  for (const mark of state.dayMarks) marksByDay.set(mark.day, mark);

  const todayInMonth = today.slice(0, 7) === state.month ? Number(today.slice(8, 10)) : null;

  function captureLiveMarks(): GhostSnapshot[] {
    const card = cardRef.current;
    if (!card) return [];
    const items = card.querySelectorAll<HTMLElement>('[data-home-mark]');
    const snapshots: GhostSnapshot[] = [];
    for (const btn of items) {
      const inner = btn.querySelector<HTMLElement>('[data-home-mark-inner]');
      if (!inner) continue;
      const computed = getComputedStyle(inner);
      if (Number(computed.opacity) < 0.05) continue;
      const x = Number(btn.dataset.x ?? '0');
      const y = Number(btn.dataset.y ?? '0');
      const clone = inner.cloneNode(true) as HTMLElement;
      clone.removeAttribute('data-home-mark-inner');
      snapshots.push({
        clone,
        x,
        y,
        fromTransform: computed.transform === 'none' ? 'none' : computed.transform,
        fromOpacity: computed.opacity,
      });
    }
    return snapshots;
  }

  useImperativeHandle(ref, () => ({
    prepareMonthTurn(instant: boolean) {
      const still = instant || prefersReducedMotion();
      pendingTurnRef.current = {
        instant: still,
        ghosts: still ? [] : captureLiveMarks(),
      };
    },
  }));

  // Turn-the-month animation when `state.month` changes.
  useLayoutEffect(() => {
    const previous = prevMonthRef.current;
    prevMonthRef.current = state.month;
    if (previous === state.month) return;

    const pending = pendingTurnRef.current;
    pendingTurnRef.current = null;

    const ghostHost = ghostsRef.current;
    const card = cardRef.current;

    // Always clear previous ghosts so rapid turns never leave stray marks behind.
    if (ghostHost) {
      for (const child of Array.from(ghostHost.children)) {
        for (const anim of child.getAnimations({ subtree: true })) anim.cancel();
      }
      ghostHost.replaceChildren();
    }

    const still = (pending?.instant ?? false) || prefersReducedMotion();
    if (still || !card) return;

    const chronologicalDir = state.month > previous ? 1 : -1;
    const visualDir = chronologicalDir * (direction === 'rtl' ? -1 : 1);

    // 1. Outgoing marks fly 18px towards the old side, scale 0.7 and fade in 110ms.
    if (ghostHost && pending?.ghosts.length) {
      for (const snap of pending.ghosts) {
        const wrapper = document.createElement('div');
        wrapper.style.position = 'absolute';
        wrapper.style.left = `${snap.x}px`;
        wrapper.style.top = `${snap.y}px`;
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
    const incoming = Array.from(card.querySelectorAll<HTMLElement>('[data-home-mark-inner]'));
    if (chronologicalDir < 0) incoming.reverse();
    const step = Math.min(12, 100 / Math.max(1, incoming.length));
    incoming.forEach((el, index) => {
      const delay = 20 + index * step;
      el.animate(
        [
          {
            transform: `translateX(${22 * visualDir}px) scale(0.55) rotate(${8 * visualDir}deg)`,
          },
          { transform: 'none' },
        ],
        { duration: popDuration, easing: popEasing, delay, fill: 'backwards' },
      );
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 90,
        delay,
        fill: 'backwards',
      });
    });

    // 3. Plain day numbers fade from 0.3 to 1 over 140ms.
    for (const num of card.querySelectorAll<HTMLElement>('[data-home-day-num]')) {
      num.animate([{ opacity: 0.3 }, { opacity: 1 }], {
        duration: 140,
        easing: 'ease-out',
      });
    }

    // 4. Pace SVG cross-fades cleanly if visible.
    if (view === 'pace') {
      card
        .querySelector<HTMLElement>('[data-home-pace-layer]')
        ?.animate([{ opacity: 0.25 }, { opacity: 1 }], {
          duration: 160,
          easing: 'ease-out',
        });
    }
  }, [state.month, direction, view]);

  function handleSegmentedChange(next: HomeBoardView) {
    const instant = lastToggleKeyboardRef.current;
    lastToggleKeyboardRef.current = false;
    if (instant) {
      setCutTransitions(true);
      requestAnimationFrame(() => setCutTransitions(false));
    } else {
      setCutTransitions(false);
    }
    if (next !== 'pace') onScrubDay(null);
    onViewChange(next, instant);
  }

  function focusCalendarDay(day: number) {
    setFocusedDay(day);
    onSelectDay(day);
    cardRef.current?.querySelector<HTMLButtonElement>(`[data-cal-day="${day}"]`)?.focus();
  }

  function handleCalendarKeyDown(day: number, event: KeyboardEvent<HTMLButtonElement>) {
    const stepRight = direction === 'rtl' ? -1 : 1;
    let delta: number | null = null;
    if (event.key === 'ArrowRight') delta = stepRight;
    else if (event.key === 'ArrowLeft') delta = -stepRight;
    else if (event.key === 'ArrowDown') delta = 7;
    else if (event.key === 'ArrowUp') delta = -7;
    else if (event.key === 'Home') {
      event.preventDefault();
      const cell = calLayout.days.get(day);
      if (cell) focusCalendarDay(Math.max(1, day - cell.weekday));
      return;
    } else if (event.key === 'End') {
      event.preventDefault();
      const cell = calLayout.days.get(day);
      if (cell) focusCalendarDay(Math.min(calLayout.daysInMonth, day + (6 - cell.weekday)));
      return;
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      pendingTurnRef.current = { instant: true, ghosts: [] };
      onMonthChange(shiftMonth(state.month, -1), true);
      return;
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      pendingTurnRef.current = { instant: true, ghosts: [] };
      onMonthChange(shiftMonth(state.month, 1), true);
      return;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onOpenDay(`${state.month}-${String(day).padStart(2, '0')}`);
      return;
    }

    if (delta === null) return;
    event.preventDefault();
    const nextDay = day + delta;
    if (nextDay >= 1 && nextDay <= calLayout.daysInMonth) {
      focusCalendarDay(nextDay);
    }
  }

  // Pace scrubbing via pointer and keyboard.
  const maxScrubDay = state.monthKind === 'future' ? 0 : Math.max(0, state.liveDay);

  function handlePacePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (view !== 'pace' || maxScrubDay <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const day = Math.min(maxScrubDay, Math.max(1, paceGeometry.dayForX(x)));
    if (day !== scrubDay) onScrubDay(day);
  }

  function handlePacePointerLeave() {
    if (scrubDay !== null) onScrubDay(null);
  }

  function handlePaceSliderKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (maxScrubDay <= 0) return;
    const current = scrubDay ?? maxScrubDay;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onScrubDay(Math.max(1, current - 1));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onScrubDay(Math.min(maxScrubDay, current + 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onScrubDay(1);
    } else if (event.key === 'End') {
      event.preventDefault();
      onScrubDay(maxScrubDay);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onScrubDay(null);
    }
  }

  const weekdayLabels = format.weekdaysShort();
  const selectedCell = calLayout.days.get(selectedDay);
  const activeTabDay =
    selectedDay >= 1 && selectedDay <= calLayout.daysInMonth
      ? selectedDay
      : focusedDay >= 1 && focusedDay <= calLayout.daysInMonth
        ? focusedDay
        : (todayInMonth ?? 1);

  const selWidth = Math.min(calLayout.cellWidth - 4, 74 * calLayout.markScale);
  const selHeight = Math.min(calLayout.cellHeight - 2, 70 * calLayout.markScale);
  const chipOffsetSign = direction === 'rtl' ? -1 : 1;

  const activeScrubDay = scrubDay ?? (maxScrubDay > 0 ? maxScrubDay : 1);
  const activeScrubValue =
    state.paceSeries.find((pt) => pt.day === activeScrubDay)?.value ??
    (state.heroMode === 'left' ? state.budgetsLeft.left : state.spent);
  const scrubValueText =
    maxScrubDay > 0
      ? `${format.date(`${state.month}-${String(activeScrubDay).padStart(2, '0')}`)}: ${
          formatAmountParts(activeScrubValue, 'ILS', { sign: 'auto', decimals: 2 }).text
        }`
      : text.noSpendingYet;

  const hasPaceSpending = state.paceSeries.length > 1 || state.dayMarks.length > 0;

  return (
    <div
      className={cn('home-board min-w-0', cutTransitions && 'home-board-cut')}
      data-view={view}
      style={{ width: cardWidth > 0 ? `${cardWidth}px` : '100%' }}
    >
      {/* Calendar | Pace segmented control above the card (Rewind button omitted for P15) */}
      <div
        className="mb-3.5 flex items-center"
        onPointerDown={() => {
          lastToggleKeyboardRef.current = false;
        }}
        onKeyDown={() => {
          lastToggleKeyboardRef.current = true;
        }}
      >
        <SegmentedControl
          label={text.viewLabel}
          size="bar"
          value={view}
          onChange={handleSegmentedChange}
          options={[
            { value: 'calendar', label: text.calendar },
            { value: 'pace', label: text.pace },
          ]}
        />
      </div>

      {/* One clean object card: no rings, no metal, no page edges */}
      <ObjectCard
        ref={cardRef}
        padding="none"
        data-home-board-card=""
        onPointerMove={handlePacePointerMove}
        onPointerLeave={handlePacePointerLeave}
        className="relative overflow-hidden"
        style={{ height: `${cardHeight}px` }}
      >
        {/* Physical LTR coordinate stage so --cx/--cy and --px/--py share one pixel origin */}
        <div dir="ltr" className="relative size-full">
          {/* Calendar weekday headers */}
          <div
            aria-hidden="true"
            className="home-board-fade home-board-cal-only pointer-events-none absolute inset-x-0 top-[22px]"
          >
            {calLayout.weekdays.map((slot) => (
              <span
                key={slot.weekday}
                className="absolute -translate-x-1/2 text-center text-[11.5px]/[24px] font-medium text-faint"
                style={{ left: slot.x, width: calLayout.cellWidth }}
              >
                {weekdayLabels[slot.weekday]}
              </span>
            ))}
          </div>

          {/* Calendar selection highlight + plain day numbers */}
          <div
            className="home-board-fade home-board-cal-only absolute inset-0"
            aria-hidden={view === 'pace' ? true : undefined}
          >
            {selectedCell && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute rounded-[18px] bg-fill transition-opacity duration-120"
                style={{
                  left: selectedCell.x,
                  top: selectedCell.y,
                  width: selWidth,
                  height: selHeight,
                  transform: 'translate(-50%, -50%)',
                }}
              />
            )}

            {calLayout.cells.map((cell) => {
              if (!cell.inMonth) {
                return (
                  <span
                    key={`out-${cell.date}`}
                    aria-hidden="true"
                    data-home-day-num=""
                    className="pointer-events-none absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center text-[15px] font-medium tabular-nums text-faint opacity-45"
                    style={{ left: cell.x, top: cell.y }}
                  >
                    {cell.day}
                  </span>
                );
              }

              const hasMark = marksByDay.has(cell.day);
              if (hasMark) return null;

              const isToday = cell.day === todayInMonth;
              const isFuture =
                state.monthKind === 'future' ||
                (state.monthKind === 'current' && todayInMonth !== null && cell.day > todayInMonth);

              return (
                <button
                  key={`plain-${cell.date}`}
                  type="button"
                  data-cal-day={cell.day}
                  tabIndex={view === 'calendar' && cell.day === activeTabDay ? 0 : -1}
                  aria-label={format.date(cell.date, { year: true })}
                  aria-pressed={selectedDay === cell.day}
                  aria-current={isToday ? 'date' : undefined}
                  onFocus={() => setFocusedDay(cell.day)}
                  onClick={() => onSelectDay(cell.day)}
                  onKeyDown={(event) => handleCalendarKeyDown(cell.day, event)}
                  className={cn(
                    'focus-ring absolute grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[14px] text-[15px] font-medium tabular-nums transition-colors duration-120 hover:bg-hover',
                    isFuture ? 'text-faint' : 'text-ink',
                  )}
                  style={{ left: cell.x, top: cell.y }}
                >
                  <span
                    data-home-day-num=""
                    className={cn(
                      isToday &&
                        'grid size-8 place-items-center rounded-full bg-ink font-semibold text-on-ink',
                    )}
                  >
                    {cell.day}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Pace SVG layer behind the flying marks */}
          <div
            data-home-pace-layer=""
            className="home-board-fade home-board-pace-only absolute inset-0"
            aria-hidden={view !== 'pace' ? true : undefined}
          >
            {hasPaceSpending ? (
              <PaceLine
                width={width}
                height={height}
                geometry={paceGeometry}
                heroMode={state.heroMode}
                monthKind={state.monthKind}
                planned={state.budgetsLeft.planned}
                prevMonth={state.prevMonth}
                series={state.paceSeries}
                scrubDay={scrubDay}
              />
            ) : (
              <div className="grid size-full place-items-center text-body text-muted">
                {text.noSpendingYet}
              </div>
            )}

            {/* Keyboard slider for reading any day on the Pace chart */}
            {view === 'pace' && hasPaceSpending && maxScrubDay > 0 && (
              <div
                role="slider"
                tabIndex={0}
                aria-label={text.paceSliderLabel}
                aria-valuemin={1}
                aria-valuemax={maxScrubDay}
                aria-valuenow={activeScrubDay}
                aria-valuetext={scrubValueText}
                onKeyDown={handlePaceSliderKeyDown}
                onBlur={() => onScrubDay(null)}
                className="focus-ring-inset absolute inset-0 rounded-object"
              >
                <span className="sr-only">{text.paceSliderHint}</span>
              </div>
            )}
          </div>

          {/* THE FLYING MARKS: one element per day with spending or upcoming charge */}
          {state.dayMarks.map((mark, index) => {
            const cell = calLayout.days.get(mark.day);
            const pace = paceGeometry.marks.get(mark.day);
            if (!cell || !pace) return null;

            const calSize = Math.round(mark.baseSize * Math.min(calLayout.markScale, 1.2));
            const k2 = calSize > 0 ? pace.targetSize / calSize : 1;
            const isSelected = selectedDay === mark.day;
            const isScrubbed = scrubDay === mark.day;
            const currentX = view === 'pace' ? pace.x : cell.x;
            const currentY = view === 'pace' ? pace.y : cell.y;
            const amountText = formatAmountParts(mark.amount, mark.currency, {
              sign: 'never',
              decimals: 2,
            }).text;
            const ariaLabel = `${format.date(mark.date, { year: true })}, ${mark.description}, ${amountText}`;

            const style: CSSProperties & Record<`--${string}`, string> = {
              '--i': String(index),
              '--cx': `${cell.x}px`,
              '--cy': `${cell.y}px`,
              '--px': `${pace.x}px`,
              '--py': `${pace.y}px`,
              '--k2': k2.toFixed(4),
              '--hit': `${calSize}px`,
            };

            return (
              <button
                key={`${state.month}-${mark.day}`}
                type="button"
                data-home-mark=""
                data-cal-day={mark.day}
                data-x={currentX}
                data-y={currentY}
                data-pace-role={pace.role}
                data-selected={isSelected ? 'true' : undefined}
                data-scrubbed={isScrubbed ? 'true' : undefined}
                tabIndex={view === 'calendar' && mark.day === activeTabDay ? 0 : -1}
                aria-label={ariaLabel}
                aria-pressed={isSelected}
                aria-current={mark.day === todayInMonth ? 'date' : undefined}
                style={style}
                onFocus={() => setFocusedDay(mark.day)}
                onClick={() => onSelectDay(mark.day)}
                onKeyDown={(event) => handleCalendarKeyDown(mark.day, event)}
                className="home-mark-btn"
              >
                <span data-home-mark-inner="" className="home-mark-inner">
                  <MerchantMark
                    description={mark.description}
                    category={mark.category}
                    categoryColor={mark.categoryColor}
                    size={calSize}
                    sticker
                    surface="raised"
                    tilt={mark.day % 2 === 1 ? 5 : -5}
                    ghost={mark.kind === 'upcoming'}
                  />
                </span>
              </button>
            );
          })}

          {/* Calendar day number chips sitting on the bottom-end corner of each mark */}
          <div
            aria-hidden="true"
            className="home-board-fade home-board-cal-only pointer-events-none absolute inset-0"
          >
            {state.dayMarks.map((mark) => {
              const cell = calLayout.days.get(mark.day);
              if (!cell) return null;
              const calSize = Math.round(mark.baseSize * Math.min(calLayout.markScale, 1.2));
              const offset = calSize / 2 - 1;
              const chipStyle: CSSProperties & Record<`--${string}`, string> = {
                '--cx': `${cell.x}px`,
                '--cy': `${cell.y}px`,
                '--bx': `${offset * chipOffsetSign}px`,
                '--by': `${offset}px`,
              };
              return (
                <span
                  key={`chip-${state.month}-${mark.day}`}
                  className="home-day-chip"
                  data-today={mark.day === todayInMonth ? 'true' : undefined}
                  style={chipStyle}
                >
                  {mark.day}
                </span>
              );
            })}
          </div>

          {/* Ghost overlay for outgoing marks during month turns */}
          <div
            ref={ghostsRef}
            aria-hidden="true"
            data-home-ghosts=""
            className="pointer-events-none absolute inset-0"
          />
        </div>
      </ObjectCard>
    </div>
  );
}
