import { defineText } from '@/i18n/text';

export const shellTexts = defineText({
  en: {
    appName: 'Money Monitor',
    search: 'Search',
    openSearch: 'Open command palette',
    pinned: 'Pinned',
    moveUp: 'Move up',
    moveDown: 'Move down',
    unpin: 'Unpin',
    sampleData: 'Sample data',
    exitSample: 'Exit',
    exitSampleLabel: 'Exit sample data',
    exitSampleFailed: 'Could not exit sample data',
    reviewAria: (label: string, count: number) => `${label}, ${count} to review`,
    budgetsAria: (label: string, percent: number) => `${label}, ${percent}% used`,
    budgetsOverAria: (label: string, percent: number) => `${label}, ${percent}% used, over budget`,
    subscriptionsAria: (label: string, name: string, weekday: string) =>
      `${label}, ${name} on ${weekday}`,
  },
  he: {
    appName: 'Money Monitor',
    search: 'חיפוש',
    openSearch: 'פתיחת שורת הפקודות',
    pinned: 'מוצמד',
    moveUp: 'הזזה למעלה',
    moveDown: 'הזזה למטה',
    unpin: 'הסרת הצמדה',
    sampleData: 'נתונים לדוגמה',
    exitSample: 'יציאה',
    exitSampleLabel: 'יציאה מנתונים לדוגמה',
    exitSampleFailed: 'לא ניתן לצאת מנתונים לדוגמה',
    reviewAria: (label: string, count: number) => `${label}, ${count} לבדיקה`,
    budgetsAria: (label: string, percent: number) => `${label}, ${percent}% נוצל`,
    budgetsOverAria: (label: string, percent: number) => `${label}, ${percent}% נוצל, חריגה`,
    subscriptionsAria: (label: string, name: string, weekday: string) =>
      `${label}, ${name} ב${weekday}`,
  },
});
