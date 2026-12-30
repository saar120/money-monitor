import { ChevronRight } from 'lucide-react';
import { useRef, useEffect, useEffectEvent } from 'react';
import { CategoryMark } from '@/domain/CategoryMark';
import { useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { Amount } from '@/ui/Amount';
import { steps } from './model';
import type { Item } from './Tanks';
import { texts } from './texts';

export interface Pair {
  first: number;
  second: number;
  scale: number;
}
interface Props {
  first: Item;
  second: Item;
  delta: number;
  busy: boolean;
  preview: (delta: number, pair?: Pair) => void;
  save: (delta: number) => void;
  cancel: () => void;
}
export function Handle({ first, second, delta, busy, preview, save, cancel }: Props) {
  const text = useText(texts);
  const format = useFormat();
  const direction = useLanguage() === 'he' ? -1 : 1;
  const drag = useRef<{ x: number; scale: number; id: number } | null>(null);
  const min = -steps(first);
  const max = steps(second);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const from = delta > 0 ? second : first;
  const to = delta > 0 ? first : second;
  function stop() {
    drag.current = null;
    cancel();
  }
  const loseWindow = useEffectEvent(() => {
    if (drag.current) stop();
  });
  useEffect(() => {
    const blur = () => loseWindow();
    window.addEventListener('blur', blur);
    return () => window.removeEventListener('blur', blur);
  }, []);
  function update(x: number) {
    const start = drag.current;
    return start ? clamp(Math.round(((x - start.x) * direction * start.scale) / 10) * 10) : 0;
  }
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={text.move + ' · ' + first.budget.name + ' / ' + second.budget.name}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={delta}
      aria-disabled={busy || min === max}
      aria-valuetext={
        delta
          ? format.amount(Math.abs(delta), 'ILS') + ' ' + text.to + ' ' + to.budget.name
          : format.amount(0, 'ILS')
      }
      className="group absolute inset-y-0 -end-[13px] z-10 flex w-5 touch-none items-center justify-center outline-none select-none aria-disabled:cursor-default cursor-ew-resize"
      onPointerDown={(e) => {
        if (busy || min === max || !e.isPrimary || e.button !== 0) return;
        const box = e.currentTarget.parentElement;
        const next = box?.nextElementSibling;
        if (!box || !next) return;
        e.currentTarget.dataset.pointer = 'true';
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        const firstWidth = box.getBoundingClientRect().width;
        const secondWidth = next.getBoundingClientRect().width;
        const scale = (first.budget.amount + second.budget.amount) / (firstWidth + secondWidth);
        drag.current = { x: e.clientX, id: e.pointerId, scale };
        preview(0, { first: firstWidth, second: secondWidth, scale });
      }}
      onPointerMove={(e) => {
        if (drag.current?.id === e.pointerId) preview(update(e.clientX));
      }}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        const value = update(e.clientX);
        drag.current = null;
        save(value);
      }}
      onPointerCancel={stop}
      onLostPointerCapture={() => {
        if (drag.current) stop();
      }}
      onBlur={stop}
      onKeyDown={(e) => {
        delete e.currentTarget.dataset.pointer;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          stop();
          return;
        }
        if (busy || drag.current) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          save(delta);
          return;
        }
        const step = e.shiftKey ? 100 : 10;
        const change = (
          { ArrowRight: direction, ArrowLeft: -direction, ArrowUp: 1, ArrowDown: -1 } as Record<
            string,
            number
          >
        )[e.key];
        if (change) {
          e.preventDefault();
          preview(clamp(delta + step * change));
        }
      }}
    >
      <span
        className={cn(
          'h-12 w-1 rounded-full bg-line group-hover:bg-ink group-focus-visible:bg-ink group-focus-visible:ring-2 group-data-pointer:ring-0 group-focus-visible:ring-accent',
          delta !== 0 && 'bg-ink',
        )}
      />
      {delta !== 0 && (
        <span className="pointer-events-none absolute bottom-full mb-2.5 flex h-9 w-max items-center gap-2 rounded-popup bg-raised ps-2 pe-3 shadow-popup">
          <CategoryMark {...from.look} size={22} />
          <ChevronRight size={13} className="text-faint rtl:rotate-180" />
          <CategoryMark {...to.look} size={22} />
          <Amount value={Math.abs(delta)} decimals={0} />
        </span>
      )}
    </div>
  );
}
