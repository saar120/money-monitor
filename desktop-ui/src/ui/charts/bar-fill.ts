import type { CSSProperties } from 'react';

/** A full width fill that slides out of its track, so its end stays round at every length. */
export const barFill =
  'h-full w-full rounded-full transition-transform ease-out [transform:translateX(calc(var(--rest)*-1))] rtl:[transform:translateX(var(--rest))] motion-reduce:transition-none';

/** How far the fill is still hidden. A share above zero shows at least a dot. */
export function barRest(ratio: number, height: number): CSSProperties {
  const rest = ratio > 0 ? `min(${(1 - ratio) * 100}%, 100% - ${height}px)` : '100%';
  return { '--rest': rest } as CSSProperties;
}
