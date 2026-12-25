export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The curve `out`: quick at first, soft at the end. */
export const outEasing = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** The spring `pop` (stiffness 520, damping 26) for `element.animate`. */
export const popEasing =
  'linear(0, 0.0407, 0.1434, 0.282, 0.4354, 0.5875, 0.7269, 0.8466, 0.9432, 1.0159, 1.0662, 1.0967, 1.1109, 1.1124, 1.1048, 1.0913, 1.0748, 1.0573, 1.0405, 1.0255, 1.0129, 1.003, 0.9958, 0.991, 0.9883, 0.9873, 0.9875, 0.9887, 0.9904, 0.9923, 0.9942, 0.9961, 1)';
export const popDuration = 425;
