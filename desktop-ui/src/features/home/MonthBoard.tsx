import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { MerchantMark } from '@/domain/MerchantMark';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { calendarLayout } from '@/lib/calendar';
import { cn } from '@/lib/cn';
import { shiftMonth, type Month } from '@/lib/month';
import { beginMonthTurn, playMonthTurn, type MonthTurn } from '@/ui/month-turn';
import { ObjectCard } from '@/ui/ObjectCard';
import { SegmentedControl } from '@/ui/SegmentedControl';
import './board.css';
import type { HomeDayMark, HomeModelState } from './model';
import { buildPaceGeometry } from './pace';
import { PaceLine } from './PaceLine';
import type { HomeBoardView } from './board-view';
import { homeTexts } from './texts';

export interface MonthBoardHandle {
  dayAt(x: number, y: number): number | undefined;
  prepareMonthTurn(instant: boolean): void;
}

export interface MonthBoardProps {
  clock: ReactNode;
  rewindDay?: number;
  ref?: Ref<MonthBoardHandle>;
  state: HomeModelState;
  today: string;
  view: HomeBoardView;
  onViewChange: (view: HomeBoardView) => void;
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

/**
 * Home's signature card: one set of marks living at two coordinates (`--cx/--cy` on the calendar,
 * `--px/--py` on the pace line). Pure CSS spring transitions make Calendar <-> Pace interruptible
 * with zero per-frame React state.
 */
export function MonthBoard({
  clock,
  rewindDay,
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
  const pendingTurnRef = useRef<MonthTurn | null>(null);
  const focusDayAfterTurnRef = useRef<number | null>(null);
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
    forecast: state.finance?.forecast,
    prevSeries: state.prevPaceSeries,
    marks: state.dayMarks,
  });

  const marksByDay = new Map<number, HomeDayMark>();
  for (const mark of state.dayMarks) marksByDay.set(mark.day, mark);

  const todayInMonth = today.slice(0, 7) === state.month ? Number(today.slice(8, 10)) : null;

  useImperativeHandle(ref, () => ({
    dayAt(clientX, clientY) {
      const rect = cardRef.current?.getBoundingClientRect();
      if (
        !rect ||
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      )
        return;
      const x = clientX - rect.left,
        y = clientY - rect.top;
      if (view === 'pace') return paceGeometry.dayForX(x);
      return calLayout.cells.find(
        (cell) =>
          cell.inMonth &&
          Math.abs(cell.x - x) <= calLayout.cellWidth / 2 &&
          Math.abs(cell.y - y) <= calLayout.cellHeight / 2,
      )?.day;
    },
    prepareMonthTurn(instant: boolean) {
      pendingTurnRef.current = beginMonthTurn(cardRef.current, instant);
    },
  }));

  // Turn-the-month animation when `state.month` changes.
  useLayoutEffect(() => {
    const previous = prevMonthRef.current;
    prevMonthRef.current = state.month;
    if (previous === state.month) return;

    const turn = pendingTurnRef.current;
    pendingTurnRef.current = null;
    const side = playMonthTurn({
      root: cardRef.current,
      ghostHost: ghostsRef.current,
      turn,
      forward: state.month > previous,
      direction,
    });

    const focusDay = focusDayAfterTurnRef.current;
    focusDayAfterTurnRef.current = null;
    if (focusDay !== null) {
      const day = Math.min(focusDay, state.daysTotal);
      cardRef.current?.querySelector<HTMLElement>(`[data-cal-day="${day}"]`)?.focus();
    }

    if (side !== 0 && view === 'pace')
      cardRef.current
        ?.querySelector('[data-home-pace-layer]')
        ?.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  }, [state.month, state.daysTotal, direction, view]);

  function handleSegmentedChange(next: HomeBoardView) {
    const instant = lastToggleKeyboardRef.current;
    lastToggleKeyboardRef.current = false;
    if (instant) {
      setCutTransitions(true);
      requestAnimationFrame(() => {
        // The new places must be laid out without motion before motion is allowed again.
        cardRef.current?.getBoundingClientRect();
        setCutTransitions(false);
      });
    } else {
      setCutTransitions(false);
    }
    if (next !== 'pace') onScrubDay(null);
    onViewChange(next);
  }

  function focusCalendarDay(day: number) {
    setFocusedDay(day);
    onSelectDay(day);
    cardRef.current?.querySelector<HTMLButtonElement>(`[data-cal-day="${day}"]`)?.focus();
  }

  function turnFromKeyboard(day: number, by: -1 | 1) {
    pendingTurnRef.current = { instant: true, ghosts: [] };
    focusDayAfterTurnRef.current = day;
    onMonthChange(shiftMonth(state.month, by), true);
  }

  function handleCalendarKeyDown(day: number, event: KeyboardEvent<HTMLButtonElement>) {
    // On the line the calendar is hidden, and its slider takes the arrow keys.
    if (view !== 'calendar') return;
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
      turnFromKeyboard(day, -1);
      return;
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      turnFromKeyboard(day, 1);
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
    if (rewindDay !== undefined || view !== 'pace' || maxScrubDay <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const day = Math.min(maxScrubDay, Math.max(1, paceGeometry.dayForX(x)));
    if (day !== scrubDay) onScrubDay(day);
  }

  function handlePacePointerLeave() {
    if (rewindDay === undefined && scrubDay !== null) onScrubDay(null);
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

  const away = (day: number) =>
    rewindDay !== undefined &&
    day > rewindDay &&
    day <= state.liveDay &&
    marksByDay.get(day)?.kind !== 'upcoming'
      ? ''
      : undefined;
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

  const hasPaceSpending = state.paceSeries.length > 1;

  return (
    <div
      className={cn('home-board min-w-0', cutTransitions && 'home-board-cut')}
      data-view={view}
      style={{ width: cardWidth > 0 ? `${cardWidth}px` : '100%' }}
    >
      {/* Calendar | Pace segmented control above the card */}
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
        {clock}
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
            inert={view === 'pace'}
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
                    data-turn-number=""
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
                  data-away={away(cell.day)}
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
                    data-turn-number=""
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
                {state.finance?.pair ? text.pair : text.missingFigure}
              </div>
            )}

            {rewindDay !== undefined && (
              <div
                className="pointer-events-none absolute inset-y-0 right-0 bg-raised opacity-[.82]"
                style={{ left: paceGeometry.xForDay(rewindDay) + 3 }}
              />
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
                data-away={away(mark.day)}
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
                <span data-turn-mark="" className="home-mark-inner">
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
                  data-away={away(mark.day)}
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
