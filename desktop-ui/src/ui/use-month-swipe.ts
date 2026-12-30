import { useRef, type TouchEvent } from 'react';
import { useLanguage } from '@/i18n/language';

const distance = 65;

/** A sideways swipe on a touch screen turns the month, in reading direction. */
export function useMonthSwipe(onTurn: (delta: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const rtl = useLanguage() === 'he';

  return {
    onTouchStart(event: TouchEvent) {
      const onControl =
        event.target instanceof Element &&
        event.target.closest('button, a, input, [role="slider"], [role="combobox"]');
      const touch = event.touches.length === 1 && !onControl ? event.touches[0] : undefined;
      start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd(event: TouchEvent) {
      const from = start.current;
      const touch = event.changedTouches[0];
      start.current = null;
      if (!from || !touch) return;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) < distance || Math.abs(dx) < Math.abs(dy) * 2) return;
      onTurn(dx < 0 === rtl ? -1 : 1);
    },
  };
}
