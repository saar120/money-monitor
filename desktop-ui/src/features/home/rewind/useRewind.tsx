import { History } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { usePageCommands } from '@/domain/commands';
import { useText } from '@/i18n/text';
import { Tooltip } from '@/ui/Tooltip';
import type { MonthBoardHandle } from '../MonthBoard';
import { homeTexts } from '../texts';

type Session = { mode: 'hold' | 'slider'; day: number; keyboard: boolean };

export function useRewind(
  board: RefObject<MonthBoardHandle | null>,
  live: number,
  context: string,
) {
  const text = useText(homeTexts);
  const [session, set] = useState<Session | null>(null);
  const clock = useRef<HTMLButtonElement>(null);
  const slider = useRef<HTMLDivElement>(null);
  const pointer = useRef<PointerEvent | null>(null);
  const mode = session?.mode;
  const end = () => set(null);
  function start(keyboard: boolean) {
    if (live) set({ mode: 'slider', day: live, keyboard });
  }
  usePageCommands(
    live
      ? [
          {
            id: 'rewind',
            label: text.rewindMonth,
            icon: History,
            keys: 'Space',
            run: () => start(true),
          },
        ]
      : [],
  );
  function move(day: number) {
    const next = Math.max(1, Math.min(live, day));
    set((current) => (current && current.day !== next ? { ...current, day: next } : current));
  }
  useLayoutEffect(() => () => set(null), [context, live]);
  useLayoutEffect(() => {
    if (!mode) return;
    document.documentElement.dataset.rewinding = '';
    if (mode === 'slider') slider.current?.focus({ preventScroll: true });
    return () => {
      delete document.documentElement.dataset.rewinding;
    };
  }, [mode]);

  const keyboard = session?.keyboard;
  useLayoutEffect(() => {
    let frame = 0;
    function atPointer() {
      const event = pointer.current;
      return event ? board.current?.dayAt(event.clientX, event.clientY) : undefined;
    }
    function track(event: PointerEvent) {
      pointer.current = event;
      if (mode !== 'hold' || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const day = atPointer();
        if (day)
          set((current) =>
            current?.mode === 'hold' && current.day !== Math.min(day, live)
              ? { ...current, day: Math.min(day, live) }
              : current,
          );
      });
    }
    function key(event: KeyboardEvent) {
      if (mode && event.key === 'Escape') {
        event.preventDefault();
        end();
        if (keyboard) clock.current?.focus({ preventScroll: true });
        return;
      }
      if (
        !live ||
        mode === 'slider' ||
        event.code !== 'Space' ||
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return;
      if (
        document.activeElement !== document.body ||
        document.querySelector(
          '[role=dialog],[role=alertdialog],[role=menu],[role=listbox],:popover-open,dialog[open]',
        )
      )
        return;
      event.preventDefault();
      if (!event.repeat && !mode)
        set({ mode: 'hold', day: Math.min(live, atPointer() ?? live), keyboard: false });
    }
    function release(event: KeyboardEvent) {
      if (event.code === 'Space' && mode === 'hold') {
        event.preventDefault();
        end();
      }
    }
    function leave() {
      pointer.current = null;
      end();
    }
    function visibility() {
      if (document.hidden) leave();
    }
    function click(event: MouseEvent) {
      if (!event.detail || !(event.target instanceof Element)) return;
      if (!event.target.closest('main button,main [role=radio],header button,[role=option]'))
        return;
      // Select returns focus to its trigger after closing.
      function clearPointerFocus() {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          active.matches('main button,main [role=radio],header button:not([aria-expanded=true])')
        )
          active.blur();
      }
      clearPointerFocus();
      if (event.target.closest('[role=option]')) requestAnimationFrame(clearPointerFocus);
    }
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', release);
    window.addEventListener('pointermove', track);
    window.addEventListener('blur', leave);
    // Electron can lose native focus while the renderer still reports focus.
    window.addEventListener('shell-window-blur', leave);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('click', click);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', release);
      window.removeEventListener('pointermove', track);
      window.removeEventListener('blur', leave);
      window.removeEventListener('shell-window-blur', leave);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('click', click);
    };
  }, [live, mode, keyboard, board]);
  const button = (
    <Tooltip content={text.rewind} keys="Space">
      <button
        ref={clock}
        type="button"
        aria-label={text.rewind}
        aria-pressed={Boolean(mode)}
        disabled={!live}
        className="focus-ring ms-auto grid size-8 place-items-center rounded-control text-muted hover:bg-fill hover:text-ink disabled:opacity-30"
        onClick={(event) => (mode ? end() : start(event.detail === 0))}
      >
        <History size={16} />
      </button>
    </Tooltip>
  );
  return { button, slider, mode, day: session?.day, move, end };
}
