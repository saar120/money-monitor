import { defineText } from '@/i18n/text';

export const syncedTexts = defineText({
  en: {
    now: 'Synced just now',
    minutes: (n: number) => `Synced ${n}m ago`,
    hours: (n: number) => `Synced ${n}h ago`,
    days: (n: number) => `Synced ${n}d ago`,
  },
  he: {
    now: 'סונכרן הרגע',
    minutes: (n: number) => (n === 1 ? 'סונכרן לפני דקה' : `סונכרן לפני ${n} דק׳`),
    hours: (n: number) =>
      n === 1 ? 'סונכרן לפני שעה' : n === 2 ? 'סונכרן לפני שעתיים' : `סונכרן לפני ${n} שע׳`,
    days: (n: number) =>
      n === 1 ? 'סונכרן לפני יום' : n === 2 ? 'סונכרן לפני יומיים' : `סונכרן לפני ${n} ימים`,
  },
});

export function syncedAgo(
  iso: string | null | undefined,
  nowMs: number,
  text: typeof syncedTexts.en,
): string | null {
  if (!iso) return null;
  const minutes = Math.floor((nowMs - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes)) return null;
  if (minutes < 1) return text.now;
  if (minutes < 60) return text.minutes(minutes);
  if (minutes < 1440) return text.hours(Math.floor(minutes / 60));
  return text.days(Math.floor(minutes / 1440));
}
