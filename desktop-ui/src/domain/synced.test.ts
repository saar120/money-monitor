import { expect, it, vi } from 'vitest';
import { syncedAgo, syncedTexts } from './synced';
it('formats elapsed sync time in English and Hebrew', () => {
  for (const [minutes, en, he] of [
    [-1, 'just now', 'הרגע'],
    [0, 'just now', 'הרגע'],
    [1, '1m ago', 'לפני דקה'],
    [59, '59m ago', 'לפני 59 דק׳'],
    [60, '1h ago', 'לפני שעה'],
    [120, '2h ago', 'לפני שעתיים'],
    [1380, '23h ago', 'לפני 23 שע׳'],
    [1440, '1d ago', 'לפני יום'],
    [2880, '2d ago', 'לפני יומיים'],
    [12960, '9d ago', 'לפני 9 ימים'],
  ] as const) {
    const iso = new Date(-minutes * 60000).toISOString();
    expect(syncedAgo(iso, 0, syncedTexts.en)).toBe(`Synced ${en}`);
    expect(syncedAgo(iso, 0, syncedTexts.he)).toBe(`סונכרן ${he}`);
  }
  for (const text of [syncedTexts.en, syncedTexts.he]) {
    expect(syncedAgo(null, 0, text)).toBeNull();
    expect(syncedAgo('invalid', 0, text)).toBeNull();
  }
});

vi.mock('@/i18n/language', () => ({}));
