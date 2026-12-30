import { popDuration, popEasing, prefersReducedMotion } from '@/lib/motion';

/**
 * Turning the month, the same on Home's board and in `MonthCalendar`. In both, a mark is
 * `[data-turn-mark]` inside an element whose centre is `data-x`, `data-y`, and a day without a mark
 * is `[data-turn-number]`.
 */
interface Ghost {
  clone: HTMLElement;
  x: string;
  y: string;
  transform: string;
  opacity: string;
}

export interface MonthTurn {
  instant: boolean;
  ghosts: Ghost[];
}

/** Call before the month changes: keeps the marks as they look now, also in the middle of a turn. */
export function beginMonthTurn(root: HTMLElement | null, instant: boolean): MonthTurn {
  const ghosts: Ghost[] = [];
  if (!root || instant || prefersReducedMotion()) return { instant: true, ghosts };
  for (const mark of root.querySelectorAll<HTMLElement>('[data-turn-mark]')) {
    const { transform, opacity } = getComputedStyle(mark);
    const { x, y } = mark.closest<HTMLElement>('[data-x]')?.dataset ?? {};
    // During fast clicks some marks have not appeared yet.
    if (Number(opacity) < 0.05 || !x || !y) continue;
    const clone = mark.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-turn-mark');
    ghosts.push({ clone, x, y, transform, opacity });
  }
  return { instant: false, ghosts };
}

interface PlayMonthTurn {
  root: HTMLElement | null;
  /** An empty layer over the marks for the ones that leave. */
  ghostHost: HTMLElement | null;
  turn: MonthTurn | null;
  forward: boolean;
  direction: 'ltr' | 'rtl';
}

/** Returns the side the new month comes from: 1 right, -1 left, 0 when nothing moves. */
export function playMonthTurn(options: PlayMonthTurn): -1 | 0 | 1 {
  const { root, ghostHost, turn, forward, direction } = options;
  // A fast second turn starts clean.
  ghostHost?.replaceChildren();
  if (!root || turn?.instant || prefersReducedMotion()) return 0;
  const side = forward === (direction === 'ltr') ? 1 : -1;

  for (const { clone, x, y, transform, opacity } of ghostHost ? (turn?.ghosts ?? []) : []) {
    const place = document.createElement('div');
    place.style.cssText = `position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-50%);pointer-events:none`;
    place.append(clone);
    ghostHost?.append(place);
    clone.animate(
      [
        { transform, opacity },
        { transform: `translateX(${-18 * side}px) scale(0.7)`, opacity: 0 },
      ],
      { duration: 110, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    ).onfinish = () => place.remove();
  }

  // In date order, the first after 20ms and all of them on their way by 120ms.
  const marks = [...root.querySelectorAll<HTMLElement>('[data-turn-mark]')];
  if (!forward) marks.reverse();
  const step = Math.min(12, 100 / marks.length);
  marks.forEach((mark, index) => {
    const delay = 20 + index * step;
    mark.animate(
      [
        { transform: `translateX(${22 * side}px) scale(0.55) rotate(${8 * side}deg)` },
        { transform: 'none' },
      ],
      { duration: popDuration, easing: popEasing, delay, fill: 'backwards' },
    );
    mark.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90, delay, fill: 'backwards' });
  });

  for (const number of root.querySelectorAll('[data-turn-number]'))
    number.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });

  return side;
}
