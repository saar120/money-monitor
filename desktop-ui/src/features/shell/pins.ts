import { useSyncExternalStore } from 'react';

export type Pin =
  | { readonly kind: 'category'; readonly id: string; readonly label: string }
  | {
      readonly kind: 'merchant';
      readonly id: string;
      readonly label: string;
      readonly category?: string | null;
    }
  | { readonly kind: 'account'; readonly id: number; readonly label: string };

export type PinKind = Pin['kind'];

export const PINS_STORAGE_KEY = 'money-monitor-pins';

export function pinKey(pin: Pick<Pin, 'kind' | 'id'>): string {
  return `${pin.kind}:${pin.id}`;
}

function isValidPin(value: unknown): value is Pin {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (typeof item.label !== 'string' || item.label.trim().length === 0) return false;
  if (item.kind === 'category') {
    return typeof item.id === 'string' && item.id.trim().length > 0;
  }
  if (item.kind === 'merchant') {
    if (typeof item.id !== 'string' || item.id.trim().length === 0) return false;
    return (
      item.category === undefined || item.category === null || typeof item.category === 'string'
    );
  }
  if (item.kind === 'account') {
    return typeof item.id === 'number' && Number.isInteger(item.id) && item.id > 0;
  }
  return false;
}

/** Parses a stored JSON string into valid, deduplicated pins. Bad data is silently ignored. */
export function parsePins(raw: string | null): readonly Pin[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const result: Pin[] = [];
  for (const entry of parsed) {
    if (!isValidPin(entry)) continue;
    const key = pinKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    if (entry.kind === 'category') {
      result.push({ kind: 'category', id: entry.id, label: entry.label });
    } else if (entry.kind === 'merchant') {
      result.push({
        kind: 'merchant',
        id: entry.id,
        label: entry.label,
        ...(entry.category !== undefined ? { category: entry.category } : {}),
      });
    } else {
      result.push({ kind: 'account', id: entry.id, label: entry.label });
    }
  }
  return result;
}

function readStoredPins(): readonly Pin[] {
  try {
    return parsePins(localStorage.getItem(PINS_STORAGE_KEY));
  } catch {
    return [];
  }
}

function writeStoredPins(pins: readonly Pin[]): void {
  try {
    localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(pins));
  } catch {
    // Ignore quota or disabled storage errors; in-memory state stays usable.
  }
}

const listeners = new Set<() => void>();
let currentPins: readonly Pin[] = readStoredPins();

function notify(): void {
  for (const listener of listeners) listener();
}

function updatePins(next: readonly Pin[]): void {
  currentPins = next;
  writeStoredPins(next);
  notify();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== PINS_STORAGE_KEY && event.key !== null) return;
    currentPins = parsePins(event.newValue);
    notify();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): readonly Pin[] {
  return currentPins;
}

export function addPin(pin: Pin): void {
  const key = pinKey(pin);
  if (currentPins.some((existing) => pinKey(existing) === key)) {
    updatePins(currentPins.map((existing) => (pinKey(existing) === key ? pin : existing)));
    return;
  }
  updatePins([...currentPins, pin]);
}

export function removePin(kind: PinKind, id: string | number): void {
  const key = pinKey({ kind, id });
  const next = currentPins.filter((pin) => pinKey(pin) !== key);
  if (next.length !== currentPins.length) updatePins(next);
}

export function movePin(fromIndex: number, toIndex: number): void {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= currentPins.length ||
    toIndex >= currentPins.length
  ) {
    return;
  }
  const next = [...currentPins];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return;
  next.splice(toIndex, 0, moved);
  updatePins(next);
}

export function isPinned(kind: PinKind, id: string | number): boolean {
  const key = pinKey({ kind, id });
  return currentPins.some((pin) => pinKey(pin) === key);
}

/** Reloads pins from localStorage (used by tests). */
export function reloadPins(): void {
  currentPins = readStoredPins();
  notify();
}

export interface UsePinsResult {
  readonly pins: readonly Pin[];
  readonly add: (pin: Pin) => void;
  readonly remove: (kind: PinKind, id: string | number) => void;
  readonly move: (fromIndex: number, toIndex: number) => void;
  readonly isPinned: (kind: PinKind, id: string | number) => boolean;
}

/** Typed sidebar pins stored on this computer. Context menus and page menus call add/remove/move. */
export function usePins(): UsePinsResult {
  const pins = useSyncExternalStore(subscribe, getSnapshot);
  return {
    pins,
    add: addPin,
    remove: removePin,
    move: movePin,
    isPinned: (kind, id) => pins.some((pin) => pinKey(pin) === pinKey({ kind, id })),
  };
}
