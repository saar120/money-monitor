import { useSyncExternalStore } from 'react';

export interface StoredChoice<T extends string> {
  get: () => T;
  set: (value: T) => void;
  /** Named like a hook, so React's compiler never skips the call. */
  useValue: () => T;
}

/** One small preference that survives a restart and updates every component that reads it. */
export function storedChoice<const T extends string>(
  key: string,
  values: readonly T[],
  fallback: T,
  /** When set (e.g. from the desktop shell), wins over any value in localStorage. */
  initial?: T,
): StoredChoice<T> {
  const listeners = new Set<() => void>();
  const stored = initial ?? localStorage.getItem(key);
  let current = values.find((value) => value === stored) ?? fallback;
  const get = () => current;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    get,
    set(value) {
      const changed = value !== current;
      current = value;
      localStorage.setItem(key, value);
      if (changed) for (const listener of listeners) listener();
    },
    useValue: () => useSyncExternalStore(subscribe, get),
  };
}
