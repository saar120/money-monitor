/** To the agora, and never `-0`. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100 + 0;
}
