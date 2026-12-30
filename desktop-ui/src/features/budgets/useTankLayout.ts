import { useLayoutEffect, useRef } from 'react';
import { outEasing, prefersReducedMotion } from '@/lib/motion';

// Remember the shells only. The labels and marks should never stretch.
export function useTankLayout(selected: number | undefined, instant: boolean, dragging: boolean) {
  const row = useRef<HTMLDivElement>(null);
  const previous = useRef(new Map<string, DOMRect>());
  const wasDragging = useRef(false);
  useLayoutEffect(() => {
    const shells = row.current?.querySelectorAll<HTMLElement>('[data-budget]') ?? [];
    const positions = new Map<string, DOMRect>();
    const animate = !instant && !dragging && !prefersReducedMotion();
    for (const button of shells) {
      const key = button.dataset.budget;
      const shell = button.firstElementChild;
      if (!key || !shell) continue;
      const box = button.getBoundingClientRect();
      positions.set(key, box);
      const before = previous.current.get(key);
      for (const animation of shell.getAnimations()) animation.cancel();
      if (!animate || !before || !box.width) continue;
      const shift = before.left - box.left;
      if (Math.abs(shift) < 1 && Math.abs(before.width - box.width) < 1) continue;
      shell.animate(
        [
          {
            transformOrigin: 'left',
            transform: `translateX(${shift}px) scaleX(${before.width / box.width})`,
          },
          { transformOrigin: 'left', transform: 'none' },
        ],
        { duration: wasDragging.current ? 260 : 220, easing: outEasing },
      );
    }
    previous.current = positions;
    wasDragging.current = dragging;
  }, [selected, instant, dragging]);
  function remember() {
    for (const button of row.current?.querySelectorAll<HTMLElement>('[data-budget]') ?? []) {
      if (button.dataset.budget)
        previous.current.set(button.dataset.budget, button.getBoundingClientRect());
    }
  }
  return { row, remember };
}
