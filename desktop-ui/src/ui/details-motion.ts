import { outEasing, popDuration, popEasing, prefersReducedMotion } from '@/lib/motion';

/** How a details object in the rail comes, changes and goes. The same on every page. */

const leavingId = 'details-leaving';

function towardsEnd(pixels: number): string {
  return `translateX(${document.documentElement.dir === 'rtl' ? -pixels : pixels}px)`;
}

export function enterDetails(card: HTMLElement | null, mark: HTMLElement | null): void {
  if (prefersReducedMotion()) {
    card?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100, easing: outEasing });
    return;
  }
  // Solid well before it stands still, so the rail never looks empty in between.
  card?.animate(
    [
      { opacity: 0.2, transform: towardsEnd(14) },
      { opacity: 1, offset: 0.6 },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 220, easing: outEasing },
  );
  mark?.animate([{ transform: 'scale(0.8)' }, { transform: 'none' }], {
    duration: popDuration,
    easing: popEasing,
  });
}

export function changeDetails(card: HTMLElement | null, mark: HTMLElement | null): void {
  // Another row was clicked while the card was on its way out: it stays.
  for (const animation of card?.getAnimations() ?? [])
    if (animation.id === leavingId) animation.cancel();
  if (prefersReducedMotion()) return;
  mark?.animate([{ transform: 'scale(0.9)' }, { transform: 'none' }], {
    duration: 160,
    easing: outEasing,
  });
}

/** True when the card is gone and may close; false when another item took its place meanwhile. */
export async function leaveDetails(card: HTMLElement | null): Promise<boolean> {
  if (!card || prefersReducedMotion()) return true;
  const leaving = card.animate([{ opacity: 1 }, { opacity: 0, transform: towardsEnd(8) }], {
    duration: 110,
    easing: outEasing,
    fill: 'forwards',
  });
  leaving.id = leavingId;
  return leaving.finished.then(
    () => true,
    () => false,
  );
}
