/**
 * Moves `Date` by a fixed offset and lets it keep ticking. Runs in the backend and, serialized by
 * Playwright, in the page, so it must not refer to anything outside itself.
 */
export function shiftClock(offsetMs: number): void {
  const RealDate = globalThis.Date;
  const now = () => RealDate.now() + offsetMs;
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length ? args : [now()], newTarget) as Date,
    apply: () => new RealDate(now()).toString(),
    get: (target, key, receiver) =>
      key === 'now' ? now : (Reflect.get(target, key, receiver) as unknown),
  });
}
