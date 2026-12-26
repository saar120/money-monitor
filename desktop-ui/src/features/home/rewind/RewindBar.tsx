import { useLayoutEffect, useRef } from 'react';
import { useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { homeTexts } from '../texts';
import type { HomeModelState } from '../model';
import type { useRewind } from './useRewind';

export function RewindBar({
  state,
  rewind,
}: {
  state: HomeModelState;
  rewind: ReturnType<typeof useRewind>;
}) {
  const text = useText(homeTexts);
  const format = useFormat();
  const rtl = useLanguage() === 'he';
  const { mode, slider, move, end } = rewind;
  const { liveDay, daysTotal, month } = state;
  const day = rewind.day ?? liveDay;
  const date = `${month}-${String(day).padStart(2, '0')}`;
  const today = day === liveDay && state.monthKind === 'current';
  const left = state.heroMode === 'left';
  const amount = format.amount(left ? state.budgetsLeft.left : state.spent, 'ILS');
  const step = rtl ? -1 : 1;
  const keys: Record<string, number> = {
    ArrowLeft: day - step,
    ArrowRight: day + step,
    ArrowUp: day + 1,
    ArrowDown: day - 1,
    Home: 1,
    End: liveDay,
    PageDown: day - 7,
    PageUp: day + 7,
  };
  const frame = useRef(0);
  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
    },
    [mode],
  );
  function drag(x: number) {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const rect = slider.current?.getBoundingClientRect();
      if (rect)
        move(
          1 + Math.round(((rtl ? rect.right - x : x - rect.left) / rect.width) * (daysTotal - 1)),
        );
    });
  }
  return (
    <div
      className="home-rewind absolute z-40 flex h-16 items-center gap-5 rounded-tile bg-ink px-6 text-canvas shadow-panel"
      data-mode={mode}
      inert={!mode}
    >
      <b className="w-[122px] text-[17px] font-[620] tracking-tight whitespace-nowrap">
        {today
          ? text.today
          : `${format.weekdayDay(date, { short: true })} ${format.date(date).replace(String(day), '').trim()}`}
      </b>
      <div
        ref={slider}
        role="slider"
        aria-label={text.rewindMonth}
        aria-valuemin={1}
        aria-valuemax={liveDay}
        aria-valuenow={day}
        aria-valuetext={`${format.weekdayDay(date)} ${format.monthParts(month).month} ${month.slice(0, 4)}, ${left ? text.leftInBudgets : text.spent} ${amount}`}
        tabIndex={mode === 'slider' ? 0 : -1}
        className="focus-ring relative flex h-7 flex-1 touch-none items-center justify-between rounded-item"
        onKeyDown={(event) => {
          const next = keys[event.key];
          if (next !== undefined) {
            event.preventDefault();
            event.stopPropagation();
            move(next);
          }
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag(event.clientX);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) drag(event.clientX);
        }}
      >
        {Array.from({ length: daysTotal }, (_, index) => (
          <i
            key={index}
            className="w-0.5 rounded-full bg-current"
            style={{
              height: index % 7 === 0 ? 14 : 8,
              opacity: index >= liveDay ? 0.12 : index % 7 === 0 ? 0.55 : 0.3,
            }}
          />
        ))}
        <span
          className="absolute -ms-px h-7 w-1 rounded-full bg-current"
          style={{ insetInlineStart: `${((day - 1) / (daysTotal - 1)) * 100}%` }}
        />
      </div>
      {mode === 'slider' && (
        <button
          type="button"
          className="focus-ring rounded-control bg-canvas/20 px-3 py-1.5 font-semibold"
          onClick={end}
        >
          {state.monthKind === 'past' ? text.done : text.today}
        </button>
      )}
    </div>
  );
}
