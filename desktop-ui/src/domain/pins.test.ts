import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPin,
  isPinned,
  movePin,
  parsePins,
  PINS_STORAGE_KEY,
  reloadPins,
  removePin,
} from './pins';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('parsePins', () => {
  it('ignores bad JSON, non-arrays, malformed items and duplicates', () => {
    expect(parsePins(null)).toEqual([]);
    expect(parsePins('{not json')).toEqual([]);
    expect(parsePins('{"kind":"category"}')).toEqual([]);
    expect(
      parsePins(
        JSON.stringify([
          null,
          42,
          { kind: 'unknown', id: 'x', label: 'X' },
          { kind: 'category', id: '', label: 'Empty id' },
          { kind: 'category', id: 'groceries', label: '' },
          { kind: 'account', id: 'not-a-number', label: 'Bad account' },
          { kind: 'account', id: 0, label: 'Zero account' },
          { kind: 'category', id: 'groceries', label: 'Groceries' },
          { kind: 'category', id: 'groceries', label: 'Duplicate' },
          { kind: 'merchant', id: 'Wolt', label: 'Wolt', category: 'dining' },
          { kind: 'account', id: 3, label: 'Hapoalim' },
        ]),
      ),
    ).toEqual([
      { kind: 'category', id: 'groceries', label: 'Groceries' },
      { kind: 'merchant', id: 'Wolt', label: 'Wolt', category: 'dining' },
      { kind: 'account', id: 3, label: 'Hapoalim' },
    ]);
  });
});

describe('pins store', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    reloadPins();
  });

  it('adds, updates, moves and removes pins in localStorage', () => {
    addPin({ kind: 'category', id: 'groceries', label: 'Groceries' });
    addPin({ kind: 'merchant', id: 'Wolt', label: 'Wolt', category: 'dining' });
    addPin({ kind: 'account', id: 1, label: 'Hapoalim' });

    expect(isPinned('category', 'groceries')).toBe(true);
    expect(isPinned('account', 2)).toBe(false);

    // Re-adding updates without duplicating.
    addPin({ kind: 'category', id: 'groceries', label: 'Supermarket' });
    expect(parsePins(localStorage.getItem(PINS_STORAGE_KEY))).toEqual([
      { kind: 'category', id: 'groceries', label: 'Supermarket' },
      { kind: 'merchant', id: 'Wolt', label: 'Wolt', category: 'dining' },
      { kind: 'account', id: 1, label: 'Hapoalim' },
    ]);

    // Move last pin to top.
    movePin(2, 0);
    expect(parsePins(localStorage.getItem(PINS_STORAGE_KEY)).map((p) => p.label)).toEqual([
      'Hapoalim',
      'Supermarket',
      'Wolt',
    ]);

    // Out-of-bounds move is ignored.
    movePin(-1, 1);
    movePin(0, 99);
    expect(parsePins(localStorage.getItem(PINS_STORAGE_KEY)).map((p) => p.label)).toEqual([
      'Hapoalim',
      'Supermarket',
      'Wolt',
    ]);

    removePin('merchant', 'Wolt');
    expect(isPinned('merchant', 'Wolt')).toBe(false);
    expect(parsePins(localStorage.getItem(PINS_STORAGE_KEY)).map((p) => p.label)).toEqual([
      'Hapoalim',
      'Supermarket',
    ]);
  });
});
