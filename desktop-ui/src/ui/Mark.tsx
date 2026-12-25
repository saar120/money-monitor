import type { LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface MarkProps {
  /** Pixel size: 20 sidebar, 28 ledger, 30 tiles/rows, 32 lists, 38 calendar/strip, 52 details, 68 review. */
  size?: number;
  /** Stored hex or CSS colour for solid marks (brand, category, institution). */
  color?: string;
  /** Override glyph colour (defaults to white). */
  glyph?: string;
  /** 24x24 SVG path from Simple Icons for a bundled brand logo. */
  brandPath?: string;
  /** Lucide icon component for a category or institution pictogram. */
  icon?: LucideIcon;
  /** Single fallback initial shown on a stable pastel when uncategorised. */
  letter?: string;
  /** Hue in degrees (0-359) for letter pastel marks. */
  hue?: number;
  /** Cut-out ring, tilt and soft shadow for pickable things (calendar, chart, details, review). */
  sticker?: boolean;
  /** Surface behind a sticker so the cut-out ring matches it. */
  surface?: 'canvas' | 'raised';
  /** Index for alternating sticker tilt (-5deg, +4deg). */
  index?: number;
  /** Explicit tilt angle in degrees (overrides alternating index tilt). */
  tilt?: number;
  /** Lift the sticker 3px and straighten it (e.g. while hovered or scrubbed). */
  raised?: boolean;
  /** Lift and straighten on pointer hover, press scale .97 on active. */
  interactive?: boolean;
  /** Expected / upcoming appearance: 55% opacity without drop shadow. */
  ghost?: boolean;
  className?: string;
}

function isDarkColor(hex?: string): boolean {
  if (!hex) return false;
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) return false;
  const value = match[1];
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 40;
}

export function Mark({
  size = 32,
  color,
  glyph,
  brandPath,
  icon: Icon,
  letter,
  hue,
  sticker = false,
  surface = 'canvas',
  index = 0,
  tilt,
  raised = false,
  interactive = false,
  ghost = false,
  className,
}: MarkProps) {
  const kind = brandPath ? 'brand' : Icon ? 'icon' : color ? 'solid' : 'letter';
  const dark = kind === 'brand' && isDarkColor(color);
  const tiltAngle = tilt ?? (index % 2 === 1 ? 4 : -5);

  const style: CSSProperties & Record<`--${string}`, string> = {
    '--s': `${size}px`,
  };
  if (color) style['--k'] = color;
  if (glyph) style['--gl'] = glyph;
  if (kind === 'letter' && hue !== undefined) style['--h'] = String(((hue % 360) + 360) % 360);
  if (sticker) {
    style['--tilt'] = `${tiltAngle}deg`;
    if (surface === 'raised') style['--ring'] = 'var(--raised)';
  }

  return (
    <span
      aria-hidden
      data-kind={kind}
      data-dark={dark ? '' : undefined}
      data-sticker={sticker ? '' : undefined}
      data-raised={raised ? '' : undefined}
      data-interactive={interactive ? '' : undefined}
      data-ghost={ghost ? '' : undefined}
      className={cn('mark', className)}
      style={style}
    >
      {brandPath ? (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d={brandPath} />
        </svg>
      ) : Icon ? (
        <Icon />
      ) : (
        <span data-letter="">{letter ?? '?'}</span>
      )}
    </span>
  );
}

export function MarkFan({
  children,
  surface = 'canvas',
  className,
}: {
  children: ReactNode;
  surface?: 'canvas' | 'raised';
  className?: string;
}) {
  const style: (CSSProperties & Record<`--${string}`, string>) | undefined =
    surface === 'raised' ? { '--ring': 'var(--raised)' } : undefined;
  return (
    <span aria-hidden className={cn('mark-fan', className)} style={style}>
      {children}
    </span>
  );
}
