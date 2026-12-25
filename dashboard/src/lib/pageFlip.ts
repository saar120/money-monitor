import { PAGE_FLIP_MS, pageCurl } from '@shared/subscription-calendar';

const STRIPS = 20;

/** A still copy of a rendered page, hidden from assistive technology and input. */
function copyPage(page: HTMLElement) {
  const copy = page.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.removeAttribute('data-page');
  return copy;
}

function box(className: string, parent: HTMLElement) {
  const element = document.createElement('div');
  element.className = className;
  parent.append(element);
  return element;
}

/** Blend into the neighbouring strip so the bend shows no bands. */
function shade(from: number, to: number, base: number, depth: number) {
  const stop = (angle: number) => `rgb(0 0 0 / ${base + Math.abs(Math.sin(angle)) * depth})`;
  return `linear-gradient(${stop(from)}, ${stop(to)})`;
}

/**
 * Turn `page` over the rings of its calendar. `change` swaps the live page to the new month and
 * resolves once it has rendered. Returns a function that ends the turn immediately.
 */
export function flipPage(options: {
  page: HTMLElement;
  stage: HTMLElement;
  forward: boolean;
  change: () => Promise<void>;
  done: () => void;
}): () => void {
  const { page, stage, forward, change, done } = options;
  const { offsetWidth: width, offsetHeight: height } = page;
  const step = height / STRIPS;
  const before = copyPage(page);
  let frame = 0;
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    stage.replaceChildren();
    done();
  };

  // The turning page is always the earlier month: it leaves going forward and returns going back.
  // Until then the old month stays on the pad.
  stage.replaceChildren(before);
  void change().then(() => {
    if (finished) return;
    const turning = forward ? before : copyPage(page);
    stage.replaceChildren();
    if (!forward) stage.append(before);
    const shadow = box('flip-shadow', stage);
    const sheet = box('flip-sheet', stage);
    const strips = Array.from({ length: STRIPS }, (_, index) => {
      const strip = box('flip-strip', sheet);
      strip.style.height = `${step + 0.75}px`;
      const front = box('flip-face', strip);
      const copy = turning.cloneNode(true) as HTMLElement;
      copy.style.width = `${width}px`;
      copy.style.height = `${height}px`;
      copy.style.transform = `translateY(${-index * step}px)`;
      front.append(copy);
      const frontShade = box('flip-shade', front);
      const back = box('flip-face flip-back', strip);
      const backShade = box('flip-shade', back);
      return { strip, frontShade, backShade };
    });

    const draw = (progress: number) => {
      const curl = pageCurl(progress, STRIPS, height);
      let low = 0;
      strips.forEach(({ strip, frontShade, backShade }, index) => {
        const { y, z, angle } = curl[index]!;
        strip.style.transform = `translate3d(0, ${y}px, ${z}px) rotateX(${angle}rad)`;
        const next = curl[index + 1]?.angle ?? angle;
        frontShade.style.background = shade(angle, next, 0, 0.16);
        // The back face is upside down, so its gradient runs from the next strip to this one.
        backShade.style.background = shade(next, angle, 0.03, 0.2);
        low = Math.max(low, y);
      });
      // Once the binding has folded over, the rest of the page is behind the pad.
      sheet.style.clipPath = curl[0]!.angle > Math.PI ? 'inset(-100% -20% 100%)' : '';
      // Lifting one corner first keeps the turn from looking mechanical.
      sheet.style.transform = `rotateZ(${-2.2 * Math.sin(Math.PI * Math.min(1, progress * 1.15))}deg)`;
      shadow.style.transform = `translateY(${low}px)`;
      shadow.style.height = `${Math.min(56, height - low)}px`;
      shadow.style.opacity = String(Math.min(1, progress * 5) * Math.min(1, low / 60));
    };

    draw(forward ? 0 : 1);
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const elapsed = Math.min(1, (now - start) / PAGE_FLIP_MS);
      if (elapsed === 1) return finish();
      draw(forward ? elapsed : 1 - elapsed);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  });
  return finish;
}
