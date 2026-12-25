import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLanguage } from '@/i18n/language';
import { cn } from '@/lib/cn';

const lightMask = 'linear-gradient(180deg, #000 0%, rgb(0 0 0 / 0.5) 45%, transparent 100%)';

function buildLightBackground(
  first: string | null | undefined,
  second: string | null | undefined,
  rtl: boolean,
): string {
  const layers: string[] = [];
  const startX = rtl ? '94%' : '6%';
  const endX = rtl ? '4%' : '96%';
  if (first) {
    layers.push(
      `radial-gradient(60% 95% at ${startX} -12%, oklch(from ${first} var(--aura-start-l) min(c, var(--aura-start-c)) h), transparent 72%)`,
    );
  }
  if (second) {
    layers.push(
      `radial-gradient(46% 80% at ${endX} -18%, oklch(from ${second} var(--aura-end-l) min(c, var(--aura-end-c)) h), transparent 72%)`,
    );
  }
  return layers.length > 0 ? layers.join(', ') : 'none';
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface PageLightProps {
  /** Largest category/primary data colour at the start side. Omit when there is no data. */
  first?: string | null;
  /** Optional second colour faintly at the end side. */
  second?: string | null;
  className?: string;
}

/**
 * Top-of-page ambient light driven by data colours (never more than two; no data, no light).
 * Cross-fades smoothly over 240ms when colours change and dims to 60% in an inactive window.
 */
export function PageLight({ first, second, className }: PageLightProps) {
  const rtl = useLanguage() === 'he';
  const [activeWindow, setActiveWindow] = useState(
    () => typeof document === 'undefined' || document.hasFocus(),
  );

  const backRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const previousBgRef = useRef<string>('none');

  const background = buildLightBackground(first, second, rtl);

  useEffect(() => {
    const onFocus = () => setActiveWindow(true);
    const onBlur = () => setActiveWindow(false);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useLayoutEffect(() => {
    const back = backRef.current;
    const front = frontRef.current;
    if (!back || !front) return;

    const prevBg = previousBgRef.current;
    previousBgRef.current = background;

    if (prevBg === background) {
      front.style.backgroundImage = background;
      return;
    }

    for (const anim of front.getAnimations()) anim.cancel();
    for (const anim of back.getAnimations()) anim.cancel();

    if (prefersReducedMotion()) {
      back.style.backgroundImage = 'none';
      front.style.backgroundImage = background;
      front.style.opacity = background === 'none' ? '0' : '1';
      return;
    }

    if (background === 'none') {
      back.style.backgroundImage = prevBg;
      front.style.backgroundImage = 'none';
      const anim = back.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 240,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      });
      void anim.finished.then(
        () => {
          back.style.backgroundImage = 'none';
        },
        () => {},
      );
      return;
    }

    back.style.backgroundImage = prevBg;
    back.style.opacity = prevBg === 'none' ? '0' : '1';
    front.style.backgroundImage = background;
    const anim = front.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 240,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
    void anim.finished.then(
      () => {
        back.style.backgroundImage = 'none';
        back.style.opacity = '0';
      },
      () => {},
    );
  }, [background]);

  return (
    <div
      aria-hidden="true"
      data-page-light=""
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 h-[300px] transition-opacity duration-200 motion-reduce:transition-none',
        activeWindow ? 'opacity-100' : 'opacity-60',
        className,
      )}
      style={{ maskImage: lightMask, WebkitMaskImage: lightMask }}
    >
      <div ref={backRef} className="absolute inset-0" />
      <div ref={frontRef} className="absolute inset-0" />
    </div>
  );
}
