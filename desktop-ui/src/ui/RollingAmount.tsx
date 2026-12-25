import { duration } from '@shared/design/tokens';
import { useLayoutEffect, useRef } from 'react';
import { formatAmountParts, type AmountSign } from '@/i18n/format';
import { cn } from '@/lib/cn';
import {
  amountClass,
  partClass,
  type AmountPart,
  type AmountSize,
  type AmountTone,
} from './amount-style';

/** Damped spring `settle` (stiffness 380, damping 36) expressed as a CSS `linear()` easing. */
const settleEasing =
  'linear(0, 0.0174, 0.0616, 0.1229, 0.1942, 0.27, 0.3465, 0.421, 0.4916, 0.5572, 0.6172, 0.6713, 0.7197, 0.7624, 0.7998, 0.8323, 0.8603, 0.8843, 0.9048, 0.9221, 0.9366, 0.9488, 0.9589, 0.9673, 0.9742, 0.9798, 0.9843, 0.988, 0.9909, 0.9933, 0.9951, 0.9966, 1)';

const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const digitMask = 'linear-gradient(transparent, #000 15%, #000 85%, transparent)';

interface Slot {
  key: string;
  char: string;
  isDigit: boolean;
  part: AmountPart;
}

function buildSlots(
  value: number,
  currency: string,
  sign: AmountSign,
  decimals: number,
): { slots: Slot[]; text: string } {
  const parts = formatAmountParts(value, currency, { sign, decimals });
  const slots: Slot[] = [];
  if (parts.sign) {
    slots.push({ key: 'sign', char: parts.sign, isDigit: false, part: 'sign' });
  }
  if (parts.symbol) {
    slots.push({ key: 'symbol', char: parts.symbol, isDigit: false, part: 'symbol' });
  }
  for (let i = 0; i < parts.integer.length; i++) {
    const ch = parts.integer[i]!;
    const fromRight = parts.integer.length - 1 - i;
    slots.push({
      key: `int-${fromRight}`,
      char: ch,
      isDigit: ch >= '0' && ch <= '9',
      part: 'integer',
    });
  }
  if (parts.decimals) {
    for (let i = 0; i < parts.decimals.length; i++) {
      const ch = parts.decimals[i]!;
      slots.push({
        key: i === 0 ? 'dot' : `dec-${i - 1}`,
        char: ch,
        isDigit: ch >= '0' && ch <= '9',
        part: 'decimals',
      });
    }
  }
  if (parts.suffix) {
    slots.push({ key: 'suffix', char: parts.suffix.trim(), isDigit: false, part: 'suffix' });
  }
  return { slots, text: parts.text };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface RollingAmountProps {
  value: number;
  currency?: string;
  size?: AmountSize;
  sign?: AmountSign;
  decimals?: number;
  tone?: AmountTone;
  /** Skip animation (e.g. keyboard trigger `event.detail === 0` or scrub). */
  instant?: boolean;
  className?: string;
}

/**
 * Displays an amount whose changed digits roll vertically with spring `settle`.
 * Interruptible: CSS transitions start from the live on-screen position.
 * Never animates on first display, for keyboard triggers (`instant`), or under reduced motion.
 */
export function RollingAmount({
  value,
  currency = 'ILS',
  size = 'hero',
  sign = 'auto',
  decimals = 2,
  tone = 'default',
  instant = false,
  className,
}: RollingAmountProps) {
  const { slots, text } = buildSlots(value, currency, sign, decimals);
  const rootRef = useRef<HTMLSpanElement>(null);
  const previousRef = useRef<Map<string, string> | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const prev = previousRef.current;
    const next = new Map<string, string>();
    for (const slot of slots) next.set(slot.key, slot.char);

    const cut = instant || !prev || prefersReducedMotion();

    // Assign right-to-left 18ms stagger only to digits that actually changed.
    let changedRank = 0;
    const changedKeys = new Map<string, number>();
    if (!cut) {
      for (let i = slots.length - 1; i >= 0; i--) {
        const slot = slots[i]!;
        if (slot.isDigit && prev.has(slot.key) && prev.get(slot.key) !== slot.char) {
          changedKeys.set(slot.key, changedRank);
          changedRank++;
        }
      }
    }

    for (const slot of slots) {
      const node = root.querySelector<HTMLElement>(`[data-slot="${slot.key}"]`);
      if (!node) continue;

      if (slot.isDigit) {
        const track = node.querySelector<HTMLElement>('[data-track]');
        if (!track) continue;
        const target = `translateY(${-Number(slot.char) * 10}%)`;
        if (cut) {
          track.style.transition = 'none';
          track.style.transform = target;
        } else {
          const rank = changedKeys.get(slot.key);
          const delay = rank === undefined ? 0 : rank * 18;
          track.style.transition = `transform ${duration.roll}ms ${settleEasing} ${delay}ms`;
          track.style.transform = target;
        }
      }

      if (!cut && !prev.has(slot.key)) {
        node.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: duration.enter,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
      }
    }

    previousRef.current = next;
  }, [slots, instant]);

  return (
    <span
      ref={rootRef}
      dir="ltr"
      data-amount={text}
      className={cn(amountClass(size, tone, text.length), className)}
    >
      <span className="sr-only select-none">{text}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {slots.map((slot) =>
          slot.isDigit ? (
            <span
              key={slot.key}
              data-slot={slot.key}
              // The line height comes after the size, or `cn` drops it. The padding keeps the edge of
              // a digit that is wider than its tightly set cell.
              className={cn(
                partClass(slot.part, size, tone),
                'relative -mx-[0.08em] inline-block h-[1.083em] overflow-hidden px-[0.08em] leading-[1.083]',
              )}
              style={{ maskImage: digitMask, WebkitMaskImage: digitMask }}
            >
              <span className="invisible">0</span>
              <span
                data-track=""
                className="absolute inset-x-[0.08em] top-0 grid will-change-transform"
                style={{ transform: `translateY(${-Number(slot.char) * 10}%)` }}
              >
                {digits.map((digit) => (
                  <span key={digit} className="block h-[1.083em] leading-[1.083]">
                    {digit}
                  </span>
                ))}
              </span>
            </span>
          ) : (
            <span
              key={slot.key}
              data-slot={slot.key}
              className={cn(partClass(slot.part, size, tone), 'leading-[1.083]')}
            >
              {slot.char}
            </span>
          ),
        )}
      </span>
    </span>
  );
}
