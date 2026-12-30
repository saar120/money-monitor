import { Ellipsis } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { formatAmountParts } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { layoutMosaic } from '@shared/design/squarify';
import { textWidth } from '@/lib/text-width';
import { Amount } from './Amount';
import { outEasing, prefersReducedMotion } from '@/lib/motion';

const texts = defineText({
  en: { other: 'Other', label: 'Spending by category' },
  he: { other: 'אחר', label: 'הוצאות לפי קטגוריה' },
});

export interface MosaicItem {
  id: string;
  label: string;
  value: number;
  color: string;
  /** Small pictogram shown on medium/small tiles. */
  icon?: ReactNode;
  /** Solid 30px mark shown in the bottom-end corner on tiles >= 100x80. */
  mark?: ReactNode;
  href?: string;
  onSelect?: (event: MouseEvent) => void;
}

export interface MosaicProps {
  items: readonly MosaicItem[];
  currency?: string;
  maxVisible?: number;
  onSelectOther?: (folded: readonly MosaicItem[], event: MouseEvent) => void;
  ariaLabel?: string;
  className?: string;
}

interface StoredRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Squarified area mosaic of categories in tinted tiles.
 * Folds tiles under 44px on a side into Other, mirrors in RTL, FLIPs without stretching text,
 * supports 2D arrow-key navigation, and reads as a list of links.
 */
export function Mosaic({
  items,
  currency = 'ILS',
  maxVisible = 8,
  onSelectOther,
  ariaLabel,
  className,
}: MosaicProps) {
  const text = useText(texts);
  const direction = useLanguage() === 'he' ? 'rtl' : 'ltr';

  const containerRef = useRef<HTMLDivElement>(null);
  const prevRectsRef = useRef<Map<string, StoredRect>>(new Map());
  const prevBoxRef = useRef<{ width: number; height: number } | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBox({ width: rect.width, height: rect.height });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const total = items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  const { rects, folded } = layoutMosaic(items, box.width, box.height, {
    gap: 6,
    direction,
    maxVisible,
    minSide: 44,
  });

  // FLIP when item values change (never on initial mount or container resize).
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || box.width <= 0 || box.height <= 0) return;

    const prevRects = prevRectsRef.current;
    const prevBox = prevBoxRef.current;
    const resized =
      !prevBox ||
      Math.abs(prevBox.width - box.width) > 1 ||
      Math.abs(prevBox.height - box.height) > 1;

    const nextRects = new Map<string, StoredRect>();
    for (const r of rects) {
      nextRects.set(r.item.id, { x: r.x, y: r.y, width: r.width, height: r.height });
    }

    if (!resized && prevRects.size > 0 && !prefersReducedMotion()) {
      for (const r of rects) {
        const el = container.querySelector<HTMLElement>(
          `[data-tile-id="${CSS.escape(r.item.id)}"]`,
        );
        if (!el) continue;
        const bg = el.querySelector<HTMLElement>('[data-tile-bg]');
        const content = el.querySelector<HTMLElement>('[data-tile-content]');
        const old = prevRects.get(r.item.id);

        if (old && bg && content) {
          const dx = old.x - r.x;
          const dy = old.y - r.y;
          const sx = r.width > 0 ? old.width / r.width : 1;
          const sy = r.height > 0 ? old.height / r.height : 1;
          if (
            Math.abs(dx) > 0.5 ||
            Math.abs(dy) > 0.5 ||
            Math.abs(sx - 1) > 0.005 ||
            Math.abs(sy - 1) > 0.005
          ) {
            for (const anim of bg.getAnimations()) anim.cancel();
            for (const anim of content.getAnimations()) anim.cancel();
            bg.animate(
              [
                { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
                { transform: 'none' },
              ],
              { duration: 260, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' },
            );
            // Content only translates so typography never stretches.
            content.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
              duration: 260,
              easing: 'cubic-bezier(0.6, 0, 0.2, 1)',
            });
          }
        } else {
          for (const anim of el.getAnimations()) anim.cancel();
          el.animate(
            [
              { opacity: 0, transform: 'scale(0.94)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 220, easing: outEasing },
          );
        }
      }
    }

    prevRectsRef.current = nextRects;
    prevBoxRef.current = { width: box.width, height: box.height };
  }, [rects, box.width, box.height]);

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLElement>) {
    const container = containerRef.current;
    if (!container) return;

    if (event.key === 'Home') {
      event.preventDefault();
      container.querySelector<HTMLElement>('[data-tile-index="0"]')?.focus();
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      container.querySelector<HTMLElement>(`[data-tile-index="${rects.length - 1}"]`)?.focus();
      return;
    }

    const dirs: Record<string, readonly [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
    };
    const vector = dirs[event.key];
    if (!vector) return;

    event.preventDefault();
    const current = rects[index];
    if (!current) return;

    const cx = current.x + current.width / 2;
    const cy = current.y + current.height / 2;
    let bestIndex = -1;
    let bestScore = Infinity;

    for (let i = 0; i < rects.length; i++) {
      if (i === index) continue;
      const other = rects[i]!;
      const ox = other.x + other.width / 2;
      const oy = other.y + other.height / 2;
      const dx = ox - cx;
      const dy = oy - cy;
      const primary = dx * vector[0] + dy * vector[1];
      if (primary <= 1) continue;
      const secondary = Math.abs(dx * vector[1] + dy * vector[0]);
      // Prefer tiles aligned along the movement axis.
      const score = primary + secondary * 2.2;
      if (score < bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }

    if (bestIndex !== -1) {
      container.querySelector<HTMLElement>(`[data-tile-index="${bestIndex}"]`)?.focus();
    }
  }

  const amountText = (value: number, short = false): string =>
    formatAmountParts(value, currency, {
      sign: 'never',
      ...(short ? { compact: true } : { decimals: 0 }),
    }).text;
  // One format for the whole group, decided by its largest tile: `₪1.5M` only when the full amount
  // has no room there. A tile too narrow for the group's format shows its icon alone.
  const largest = rects[0];
  const compact =
    largest !== undefined &&
    textWidth(amountText(largest.item.value), 650, 15) > largest.width - 26;

  return (
    <div
      ref={containerRef}
      role="list"
      aria-label={ariaLabel ?? text.label}
      className={cn('relative h-[300px] w-full', className)}
    >
      {rects.map((rect, index) => {
        const isOther = rect.item.id === '__other__';
        const source = isOther ? null : (rect.item as MosaicItem);
        const label = isOther ? text.other : source!.label;
        const value = rect.item.value;
        const percent = total > 0 ? Math.round((value / total) * 100) : 0;
        const formatted = amountText(value);
        const accessibleName = `${label}, ${formatted}, ${percent}%`;

        const shown = compact ? amountText(value, true) : formatted;
        const fitsNameAndAmount =
          textWidth(shown, 650, 15) <= rect.width - 26 &&
          rect.height >= 54 &&
          rect.width >= Math.min(150, Math.max(72, textWidth(label, 550, 13) + 26));
        const fitsIconAndAmount =
          !fitsNameAndAmount && textWidth(shown, 650, 14) <= rect.width - 18 && rect.height >= 52;
        const showCornerMark =
          !isOther && Boolean(source?.mark) && rect.width >= 100 && rect.height >= 80;

        const iconNode = isOther ? <Ellipsis size={16} /> : source?.icon;
        const bgStyle: (CSSProperties & Record<`--${string}`, string>) | undefined = isOther
          ? undefined
          : { '--k': source!.color };

        const tileClass = cn(
          'focus-ring group absolute block overflow-visible rounded-tile squircle text-start transition-transform duration-(--duration-enter) ease-out active:scale-[0.985] active:duration-(--duration-press) motion-reduce:transition-none motion-reduce:active:scale-100',
        );

        const inner = (
          <>
            <span
              data-tile-bg=""
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-0 origin-top-left rounded-tile squircle',
                isOther ? 'bg-fill' : 'tile',
              )}
              style={bgStyle}
            />
            <span
              data-tile-content=""
              aria-hidden="true"
              className={cn(
                'relative flex h-full w-full flex-col overflow-hidden rounded-tile squircle',
                isOther
                  ? 'text-muted'
                  : 'text-[oklch(from_var(--k)_var(--tile-ink-l)_min(c,var(--tile-ink-c))_h)]',
                fitsNameAndAmount
                  ? 'items-start justify-start px-[13px] py-[10px]'
                  : fitsIconAndAmount
                    ? 'items-start justify-start px-[9px] py-[10px]'
                    : 'items-center justify-center p-1',
              )}
              style={bgStyle}
            >
              {fitsNameAndAmount ? (
                <>
                  <span className="max-w-full truncate text-body font-[550]">
                    <bdi>{label}</bdi>
                  </span>
                  <Amount
                    value={value}
                    currency={currency}
                    sign="never"
                    decimals={0}
                    compact={compact}
                    tone="inherit"
                    className="text-[15px]/[20px] font-[650] tracking-[-0.02em] select-none"
                  />
                </>
              ) : fitsIconAndAmount ? (
                <>
                  {iconNode && (
                    <span className="mb-0.5 grid place-items-center [&>svg]:size-4 [&>svg]:stroke-[1.85]">
                      {iconNode}
                    </span>
                  )}
                  <Amount
                    value={value}
                    currency={currency}
                    sign="never"
                    decimals={0}
                    compact={compact}
                    tone="inherit"
                    className="text-[14px]/[18px] font-[650] tracking-[-0.02em] select-none"
                  />
                </>
              ) : (
                <span className="grid place-items-center [&>svg]:size-4 [&>svg]:stroke-[1.85]">
                  {iconNode ?? (
                    <span className="text-micro font-semibold">{label.slice(0, 1)}</span>
                  )}
                </span>
              )}

              {showCornerMark && (
                <span className="pointer-events-none absolute end-2.5 bottom-2.5">
                  {source?.mark}
                </span>
              )}
            </span>
          </>
        );

        const posStyle: CSSProperties = {
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
        };

        const handleClick = isOther
          ? onSelectOther
            ? (event: MouseEvent) => onSelectOther(folded, event)
            : undefined
          : source?.onSelect;

        return (
          <div key={rect.item.id} role="listitem" className="contents">
            {source?.href ? (
              <a
                href={source.href}
                data-tile-id={rect.item.id}
                data-tile-index={index}
                aria-label={accessibleName}
                title={`${label} · ${formatted} (${percent}%)`}
                onClick={handleClick}
                onKeyDown={(event) => handleKeyDown(index, event)}
                className={tileClass}
                style={posStyle}
              >
                {inner}
              </a>
            ) : (
              <button
                type="button"
                data-tile-id={rect.item.id}
                data-tile-index={index}
                aria-label={accessibleName}
                title={`${label} · ${formatted} (${percent}%)`}
                onClick={handleClick}
                onKeyDown={(event) => handleKeyDown(index, event)}
                className={tileClass}
                style={posStyle}
              >
                {inner}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
