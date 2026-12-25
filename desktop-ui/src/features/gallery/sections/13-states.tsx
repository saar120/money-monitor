import { Bell, Globe, Inbox, Shield, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { defineText, useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { ObjectCard } from '@/ui/ObjectCard';
import { LoadFailed } from '@/ui/Section';
import { Skeleton, SkeletonRow, SkeletonText } from '@/ui/Skeleton';
import { Strip } from '@/ui/Strip';
import { Switch } from '@/ui/Switch';
import { toasts } from '@/ui/toast';

export const title = 'Containers and states';

const texts = defineText({
  en: {
    strips: 'Strips (plain, warning, critical, positive)',
    stripPlain: 'Sample data is active on this workspace.',
    stripWarning: 'Check the category',
    stripCritical: '2 accounts failed to sync.',
    stripPositive: '14 new transactions imported.',
    exit: 'Exit',
    review: 'Review',
    cardsAndSettings: 'Object card & grouped rows',
    cardTitle: 'Hapoalim',
    cardLast4: '•••• 6789',
    cardMeta: 'Synced 12 minutes ago',
    settingsGroup: 'Preferences',
    rowLanguage: 'Language',
    rowLanguageValue: 'English',
    rowAlerts: 'Large expense alerts',
    rowPrivacy: 'Hide balances on startup',
    rowLong: 'Long Settings Label With Eighty Characters To Prove Clean Truncation Without Wrap',
    statesSection: 'Skeleton, empty state & section failure',
    emptyTitle: 'No matching transactions',
    emptyDescription: 'Clear filters to see the rest of December.',
    clearFilters: 'Clear filters',
    retried: 'Retried section query',
  },
  he: {
    strips: 'רצועות מצב (רגיל, אזהרה, שגיאה, הצלחה)',
    stripPlain: 'נתוני הדגמה פעילים כרגע.',
    stripWarning: 'כדאי לבדוק את הקטגוריה',
    stripCritical: 'סנכרון נכשל עבור 2 חשבונות.',
    stripPositive: 'יובאו 14 עסקאות חדשות.',
    exit: 'יציאה',
    review: 'בדיקה',
    cardsAndSettings: 'כרטיס אובייקט ושורות הגדרות',
    cardTitle: 'הפועלים',
    cardLast4: '•••• 6789',
    cardMeta: 'סונכרן לפני 12 דקות',
    settingsGroup: 'העדפות',
    rowLanguage: 'שפה',
    rowLanguageValue: 'עברית',
    rowAlerts: 'התראות על הוצאה גבוהה',
    rowPrivacy: 'הסתרת יתרות בפתיחה',
    rowLong: 'כותרת הגדרה ארוכה מאוד לבדיקת קיצור טקסט נקי בתוך שורת הגדרות בלי שבירת שורה 1234',
    statesSection: 'שלד טעינה, מצב ריק ושגיאת מקטע',
    emptyTitle: 'אין עסקאות תואמות',
    emptyDescription: 'ניקוי המסננים יציג את שאר חודש דצמבר.',
    clearFilters: 'ניקוי מסננים',
    retried: 'נשלח ניסיון חוזר',
  },
});

export default function StatesSection() {
  const text = useText(texts);
  const [alerts, setAlerts] = useState(true);
  const [privacy, setPrivacy] = useState(false);

  return (
    <div className="grid gap-8">
      <div className="grid gap-2.5">
        <h3 className="text-small font-medium text-muted">{text.strips}</h3>
        <div className="grid gap-2 md:grid-cols-2">
          <Strip
            tone="plain"
            action={
              <Button variant="quiet" size="md">
                {text.exit}
              </Button>
            }
          >
            {text.stripPlain}
          </Strip>
          <Strip tone="warning" icon={<Sparkles size={15} aria-hidden className="shrink-0" />}>
            {text.stripWarning}
          </Strip>
          <Strip
            tone="critical"
            action={
              <Button variant="secondary" size="md">
                {text.review}
              </Button>
            }
          >
            {text.stripCritical}
          </Strip>
          <Strip tone="positive">{text.stripPositive}</Strip>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid content-start gap-3">
          <h3 className="text-small font-medium text-muted">{text.cardsAndSettings}</h3>
          <ObjectCard className="grid gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-title text-ink">
                  <span>{text.cardTitle}</span>
                  <bdi dir="ltr" className="text-small font-normal text-muted tabular-nums">
                    {text.cardLast4}
                  </bdi>
                </p>
                <p className="text-small text-muted">{text.cardMeta}</p>
              </div>
              <span dir="ltr" className="font-display text-figure-md text-ink tabular-nums">
                ₪1,234,567.89
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-3 text-small text-muted">
              <span>Wolt</span>
              <span dir="ltr" className="tabular-nums text-ink">
                −₪0.01
              </span>
            </div>
          </ObjectCard>
        </div>

        <GroupedRows title={text.settingsGroup}>
          <GroupRow
            icon={<Globe size={16} />}
            label={text.rowLanguage}
            trailing={<span className="text-body">{text.rowLanguageValue}</span>}
            onClick={() => toasts.add({ title: text.rowLanguage })}
          />
          <GroupRow
            icon={<Bell size={16} />}
            label={text.rowAlerts}
            trailing={<Switch label={text.rowAlerts} checked={alerts} onChange={setAlerts} />}
          />
          <GroupRow
            icon={<Shield size={16} />}
            label={text.rowPrivacy}
            trailing={<Switch label={text.rowPrivacy} checked={privacy} onChange={setPrivacy} />}
          />
          <GroupRow label={text.rowLong} onClick={() => {}} />
        </GroupedRows>
      </div>

      <div className="grid gap-3">
        <h3 className="text-small font-medium text-muted">{text.statesSection}</h3>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="grid content-start gap-3 rounded-tile bg-canvas p-4 shadow-[0_0_0_var(--hair)_var(--line)]">
            <Skeleton className="h-5 w-32" />
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonText lines={2} />
          </div>

          <div className="rounded-tile bg-canvas shadow-[0_0_0_var(--hair)_var(--line)]">
            <EmptyState
              icon={<Inbox size={18} />}
              title={text.emptyTitle}
              description={text.emptyDescription}
              action={<Button variant="secondary">{text.clearFilters}</Button>}
            />
          </div>

          <div className="grid content-start gap-3">
            <LoadFailed onRetry={() => toasts.add({ title: text.retried, type: 'positive' })} />
          </div>
        </div>
      </div>
    </div>
  );
}
