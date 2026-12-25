import { Ellipsis } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { formatAmountParts } from '@/i18n/format';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { Amount } from './Amount';

const texts = defineText({
  en: { other: 'Other', label: 'Spending by category' },
  he: { other: 'אחר', label: 'הוצאות לפי קטגוריה' },
});

export interface CategoryStripItem {
  id: string;
  label: string;
  value: number;
  color: string;
  icon?: ReactNode;
  href?: string;
  onSelect?: (event: MouseEvent) => void;
}

export interface CategoryStripProps {
  items: readonly CategoryStripItem[];
  currency?: string;
  onSelectOther?: (folded: readonly CategoryStripItem[], event: MouseEvent) => void;
  ariaLabel?: string;
  className?: string;
}

interface StripSegment {
  id: string;
  label: string;
  value: number;
  color?: string;
  icon?: ReactNode;
  href?: string;
  onSelect?: (event: MouseEvent) => void;
  isOther: boolean;
  width: number;
  percent: number;
}

const GAP = 3;
const MIN_SEGMENT_WIDTH = 38;

let measureContext: CanvasRenderingContext2D | null | undefined;

function measureTextWidth(text: string, font: string, fallbackCharWidth: number): number {
  if (typeof document === 'undefined') return Math.ceil(text.length * fallbackCharWidth);
  if (measureContext === undefined) {
    measureContext = document.createElement('canvas').getContext('2d');
  }
  if (!measureContext) return Math.ceil(text.length * fallbackCharWidth);
  measureContext.font = font;
  return Math.ceil(measureContext.measureText(text).width);
}

function buildSegments(
  items: readonly CategoryStripItem[],
  containerWidth: number,
  otherLabel: string,
  onSelectOther?: (folded: readonly CategoryStripItem[], event: MouseEvent) => void,
): StripSegment[] {
  const positive = items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  if (positive.length === 0) return [];

  let total = 0;
  for (const item of positive) total += item.value;
  if (total <= 0) return [];

  const kept = [...positive];
  const folded: CategoryStripItem[] = [];
  let otherValue = 0;

  // Fold any trailing segment narrower than 38px into Other.
  for (;;) {
    const count = kept.length + (otherValue > 0 ? 1 : 0);
    const available = Math.max(0, containerWidth - GAP * Math.max(0, count - 1));
    const smallest = kept[kept.length - 1];
    if (!smallest || kept.length <= 1) break;
    const smallestWidth = (smallest.value / total) * available;
    const otherWidth = otherValue > 0 ? (otherValue / total) * available : Infinity;
    if (smallestWidth >= MIN_SEGMENT_WIDTH && otherWidth >= MIN_SEGMENT_WIDTH) break;
    const removed = kept.pop()!;
    folded.unshift(removed);
    otherValue += removed.value;
  }

  const count = kept.length + (otherValue > 0 ? 1 : 0);
  const available = Math.max(0, containerWidth - GAP * Math.max(0, count - 1));

  const segments: StripSegment[] = kept.map((item) => ({
    id: item.id,
    label: item.label,
    value: item.value,
    color: item.color,
    icon: item.icon,
    href: item.href,
    onSelect: item.onSelect,
    isOther: false,
    width: (item.value / total) * available,
    percent: Math.round((item.value / total) * 100),
  }));

  if (otherValue > 0) {
    segments.push({
      id: '__other__',
      label: otherLabel,
      value: otherValue,
      icon: <Ellipsis size={15} />,
      onSelect: onSelectOther ? (event) => onSelectOther(folded, event) : undefined,
      isOther: true,
      width: (otherValue / total) * available,
      percent: Math.round((otherValue / total) * 100),
    });
  }

  return segments;
}

/**
 * One-row proportional strip of categories in tile tones, 38px high, radius 10, gap 3.
 * Drops amount then label before anything clips; folds segments under 38px into Other.
 */
export function CategoryStrip({
  items,
  currency = 'ILS',
  onSelectOther,
  ariaLabel,
  className,
}: CategoryStripProps) {
  const text = useText(texts);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const next = node.getBoundingClientRect().width;
      if (next > 0) setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const segments = buildSegments(items, width, text.other, onSelectOther);
  if (segments.length === 0) return null;

  return (
    <div
      ref={ref}
      role="list"
      aria-label={ariaLabel ?? text.label}
      className={cn('flex h-[38px] w-full gap-[3px]', className)}
    >
      {segments.map((segment) => {
        const formatted = formatAmountParts(segment.value, currency, {
          sign: 'never',
          decimals: 0,
        }).text;
        const labelWidth = measureTextWidth(segment.label, '550 13px system-ui, sans-serif', 7.2);
        const amountWidth = measureTextWidth(formatted, '550 12px system-ui, sans-serif', 6.8);
        const iconSlot = segment.icon ? 23 : 0;

        // Keep at least 12px gap between label and amount at every width; drop before clipping.
        const fitsLabelAndAmount =
          segment.width >= 150 && segment.width >= 22 + iconSlot + labelWidth + 12 + amountWidth;
        const fitsLabelOnly = segment.width >= 100 && segment.width >= 22 + iconSlot + labelWidth;
        const showWideTruncated = !fitsLabelOnly && segment.width >= 200;

        const showLabel = fitsLabelAndAmount || fitsLabelOnly || showWideTruncated;
        const showAmount = fitsLabelAndAmount || (showWideTruncated && segment.width >= 240);

        const accessibleName = `${segment.label}, ${formatted}, ${segment.percent}%`;
        const style: CSSProperties & Record<`--${string}`, string> = {
          flex: `${segment.value} 1 0%`,
          minWidth: `${MIN_SEGMENT_WIDTH}px`,
        };
        if (segment.color) style['--k'] = segment.color;

        const sharedClass = cn(
          'press-scale focus-ring relative flex h-full items-center gap-[7px] overflow-hidden rounded-[10px] squircle text-body font-[550] whitespace-nowrap',
          showLabel ? 'px-[11px]' : 'justify-center px-0',
          segment.isOther ? 'bg-fill text-muted' : 'tile',
        );

        const content = (
          <>
            {segment.icon && (
              <span
                aria-hidden="true"
                className="grid shrink-0 place-items-center [&>svg]:size-4 [&>svg]:stroke-[1.85]"
              >
                {segment.icon}
              </span>
            )}
            {showLabel && (
              <span
                className={cn('min-w-0', showAmount && 'me-3', showWideTruncated && 'truncate')}
              >
                <bdi>{segment.label}</bdi>
              </span>
            )}
            {showAmount && (
              <span className="ms-auto shrink-0">
                <Amount
                  value={segment.value}
                  currency={currency}
                  size="small"
                  sign="never"
                  decimals={0}
                  tone="inherit"
                  className="select-none"
                />
              </span>
            )}
          </>
        );

        return (
          <div key={segment.id} role="listitem" className="contents">
            {segment.href ? (
              <a
                href={segment.href}
                aria-label={accessibleName}
                title={`${segment.label} · ${formatted}`}
                onClick={segment.onSelect}
                className={sharedClass}
                style={style}
              >
                {content}
              </a>
            ) : (
              <button
                type="button"
                aria-label={accessibleName}
                title={`${segment.label} · ${formatted}`}
                onClick={segment.onSelect}
                className={sharedClass}
                style={style}
              >
                {content}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
