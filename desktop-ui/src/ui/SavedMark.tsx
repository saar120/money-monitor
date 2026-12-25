import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';

const texts = defineText({
  en: { saved: 'Saved' },
  he: { saved: 'נשמר' },
});

interface SavedMarkProps {
  /** Shows the check; pops in, holds 1.2 s, then fades out over 200 ms. */
  shown: boolean;
  /** Increment to replay the pop-and-hold cycle even while `shown` stays true. */
  version?: number;
  className?: string;
}

/** Confirmation check that pops in, holds 1.2 s, and fades out. */
export function SavedMark({ shown, version = 0, className }: SavedMarkProps) {
  const text = useText(texts);
  const token = shown ? String(version) : null;
  const [expiredToken, setExpiredToken] = useState<string | null>(null);
  const iconRef = useRef<HTMLSpanElement>(null);

  if (!shown && expiredToken !== null) setExpiredToken(null);
  const visible = token !== null && expiredToken !== token;

  useEffect(() => {
    if (!visible) return;
    const node = iconRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let anim: Animation | undefined;
    if (node && !reduced) {
      anim = node.animate(
        [
          { opacity: 0, transform: 'scale(0.55)' },
          { opacity: 1, transform: 'scale(1.12)', offset: 0.65 },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
      );
    }

    const holdTimer = setTimeout(() => {
      if (node && !reduced) {
        anim = node.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 200,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        });
      }
    }, 1200);

    const hideTimer = setTimeout(() => setExpiredToken(token), reduced ? 1200 : 1420);

    return () => {
      clearTimeout(holdTimer);
      clearTimeout(hideTimer);
      anim?.cancel();
    };
  }, [visible, token]);

  if (!visible) return null;

  return (
    <span
      ref={iconRef}
      role="status"
      aria-label={text.saved}
      className={cn(
        'inline-grid size-4 shrink-0 place-items-center rounded-full bg-positive/14 text-positive',
        className,
      )}
    >
      <Check size={11} strokeWidth={2.75} aria-hidden />
    </span>
  );
}
