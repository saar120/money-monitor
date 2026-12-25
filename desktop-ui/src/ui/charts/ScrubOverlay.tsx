import type { KeyboardEvent, PointerEvent } from 'react';
import { useRef } from 'react';
import { cn } from '@/lib/cn';
import { nearestIndex, stepScrubIndex } from './scrub';

export interface ScrubPoint {
  readonly x: number;
  readonly y?: number | null;
  readonly valueText: string;
}

export interface ScrubOverlayProps {
  /** Pixel positions for each item along the horizontal axis. */
  points: readonly ScrubPoint[];
  /** Vertical bounds of the plot area in pixels. */
  plotTop: number;
  plotBottom: number;
  /** Accessible name for the keyboard scrub slider. */
  label: string;
  /** Currently scrubbed index, or null when idle. */
  activeIndex: number | null;
  /** Called immediately when the scrubbed index changes (0ms, no easing). */
  onScrubChange: (index: number | null) => void;
  /** Called when the user clicks, drags through (if `dragSelect`), or presses Enter/Space. */
  onSelect?: (index: number, viaKeyboard: boolean) => void;
  /** When true, dragging pointer across columns fires `onSelect` as each column is entered. */
  dragSelect?: boolean;
  /** Show the circular dot at `(x, y)` on line/step charts. */
  showDot?: boolean;
  /** Hide the hairline (e.g. while a stretch band is being dragged). */
  hideIndicator?: boolean;
  /** Optional Shift+Arrow handler (used by AreaChart to start a stretch from the keyboard). */
  onShiftArrow?: (direction: -1 | 1) => void;
  /** Optional Escape handler when activeIndex is null (e.g. clearing an active stretch). */
  onEscape?: () => void;
  className?: string;
}

/**
 * Shared pointer, touch, and keyboard scrub layer for every axis chart.
 * Hairline and dot follow in the same frame with zero easing; no tooltip box.
 */
export function ScrubOverlay(props: ScrubOverlayProps) {
  const {
    points,
    plotTop,
    plotBottom,
    label,
    activeIndex,
    onScrubChange,
    onSelect,
    dragSelect = false,
    showDot = false,
    hideIndicator = false,
    onShiftArrow,
    onEscape,
    className,
  } = props;

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const pointerDownRef = useRef(false);
  const xs = points.map((p) => p.x);

  function indexFromClientX(clientX: number): number | null {
    const el = surfaceRef.current;
    if (!el || xs.length === 0) return null;
    const rect = el.getBoundingClientRect();
    const index = nearestIndex(clientX - rect.left, xs);
    return index >= 0 ? index : null;
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    pointerDownRef.current = true;
    const index = indexFromClientX(event.clientX);
    if (index === null) return;

    if (dragSelect || event.pointerType !== 'mouse') {
      draggingRef.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (index !== activeIndex) onScrubChange(index);
    if (dragSelect && onSelect) onSelect(index, false);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const index = indexFromClientX(event.clientX);
    if (index === null) return;
    if (index !== activeIndex) onScrubChange(index);
    if (draggingRef.current && dragSelect && onSelect) {
      onSelect(index, false);
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const wasDragging = draggingRef.current;
    draggingRef.current = false;
    pointerDownRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!wasDragging && onSelect) {
      const index = indexFromClientX(event.clientX);
      if (index !== null) onSelect(index, false);
    }
    if (event.pointerType !== 'mouse') {
      onScrubChange(null);
    }
  }

  function handlePointerLeave(event: PointerEvent<HTMLDivElement>) {
    if (draggingRef.current) return;
    if (event.pointerType === 'mouse') {
      onScrubChange(null);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.shiftKey &&
      onShiftArrow &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      event.preventDefault();
      onShiftArrow(event.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && onSelect && activeIndex !== null) {
      event.preventDefault();
      onSelect(activeIndex, true);
      return;
    }
    const next = stepScrubIndex(activeIndex, event.key, points.length);
    if (next === undefined) return;
    event.preventDefault();
    if (next === null && activeIndex === null) {
      onEscape?.();
      return;
    }
    onScrubChange(next);
  }

  const activePoint = activeIndex !== null ? points[activeIndex] : undefined;
  const lineHeight = Math.max(0, plotBottom - plotTop);

  return (
    <div
      ref={surfaceRef}
      role="slider"
      tabIndex={points.length > 0 ? 0 : -1}
      aria-label={label}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, points.length - 1)}
      aria-valuenow={activeIndex ?? Math.max(0, points.length - 1)}
      aria-valuetext={(activePoint ?? points.at(-1))?.valueText}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        draggingRef.current = false;
        pointerDownRef.current = false;
        onScrubChange(null);
      }}
      onPointerLeave={handlePointerLeave}
      onFocus={() => {
        // Only activate keyboard scrub when focus did not originate from a pointer click.
        if (!pointerDownRef.current && activeIndex === null && points.length > 0) {
          onScrubChange(points.length - 1);
        }
      }}
      onBlur={() => {
        if (!draggingRef.current) onScrubChange(null);
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        'absolute inset-0 touch-pan-y rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        dragSelect && 'cursor-ew-resize',
        !dragSelect && onSelect && 'cursor-pointer',
        className,
      )}
    >
      {!hideIndicator && activePoint && lineHeight > 0 && (
        <>
          <div
            aria-hidden
            data-scrub-hairline=""
            className="pointer-events-none absolute top-0 left-0 w-px bg-ink/20"
            style={{
              height: `${lineHeight}px`,
              transform: `translate3d(${activePoint.x}px, ${plotTop}px, 0)`,
            }}
          />
          {showDot && activePoint.y != null && (
            <div
              aria-hidden
              data-scrub-dot=""
              className="pointer-events-none absolute top-0 left-0 size-2.5 rounded-full border-2 border-canvas bg-ink"
              style={{
                transform: `translate3d(${activePoint.x - 5}px, ${activePoint.y - 5}px, 0)`,
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
