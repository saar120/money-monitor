import { useState } from 'react';
import { defineText, useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog, type DialogSize } from '@/ui/Dialog';
import { Drawer } from '@/ui/Drawer';
import { Field } from '@/ui/Field';
import { InkBar, InkBarButton } from '@/ui/InkBar';
import { MoneyInput } from '@/ui/MoneyInput';
import { TextField } from '@/ui/TextField';
import { toasts } from '@/ui/toast';

export const title = 'Overlays and bars';

const texts = defineText({
  en: {
    dialogs: 'Dialogs (400, 480, 520, 720, large)',
    dialogLabel: (size: string) => `Dialog ${size}`,
    dialogTitle: 'New monthly budget',
    dialogDescription: 'Set a spending limit for Groceries.',
    budgetName: 'Budget name',
    budgetLimit: 'Monthly limit',
    cancel: 'Cancel',
    save: 'Save',
    confirmTrigger: 'Delete account…',
    confirmTitle: 'Delete Isracard •••• 4580?',
    confirmConsequence:
      '428 transactions from this account will be removed. This cannot be undone.',
    confirmAction: 'Delete account',
    drawerTrigger: 'Open end drawer',
    drawerTitle: 'Wolt · −₪148.50',
    drawerBody: 'Swipe toward the end edge on touch, or press Escape to close.',
    inkBarSection: 'Ink bar (save bar & selection bar)',
    unsavedChanges: 'Unsaved changes',
    discard: 'Discard',
    selectedCount: '3 selected',
    categorize: 'Set category',
    toggleFloating: 'Toggle floating InkBar',
    toastsSection: 'Toasts (bottom centre)',
    toastPlain: 'Plain toast',
    toastPositive: 'Positive toast',
    toastWarning: 'Warning toast',
    toastCritical: 'Critical toast',
    toastAction: 'Toast with undo',
    toastSaved: 'Budget saved',
    toastReview: '2 transactions need review',
    toastFailed: 'Sync failed for Isracard',
    toastMoved: 'Moved ₪250 to Groceries',
    undo: 'Undo',
  },
  he: {
    dialogs: 'חלונות דו-שיח (400, 480, 520, 720, large)',
    dialogLabel: (size: string) => `חלון ${size}`,
    dialogTitle: 'תקציב חודשי חדש',
    dialogDescription: 'הגדרת תקרת הוצאה עבור מצרכים.',
    budgetName: 'שם תקציב',
    budgetLimit: 'תקרה חודשית',
    cancel: 'ביטול',
    save: 'שמירה',
    confirmTrigger: 'מחיקת חשבון…',
    confirmTitle: 'למחוק את ישראכרט •••• 4580?',
    confirmConsequence: '428 עסקאות מחשבון זה יימחקו. לא ניתן לבטל פעולה זו.',
    confirmAction: 'מחיקת חשבון',
    drawerTrigger: 'פתיחת מגירת צד',
    drawerTitle: 'Wolt · −₪148.50',
    drawerBody: 'במגע ניתן לגרור לכיוון הקצה לסגירה, או ללחוץ Escape.',
    inkBarSection: 'סרגל דיו צף (שמירה ובחירה)',
    unsavedChanges: 'שינויים שלא נשמרו',
    discard: 'ביטול',
    selectedCount: '3 נבחרו',
    categorize: 'הגדרת קטגוריה',
    toggleFloating: 'הצגת סרגל צף',
    toastsSection: 'התראות (מרכז תחתון)',
    toastPlain: 'התראה רגילה',
    toastPositive: 'התראת הצלחה',
    toastWarning: 'התראת אזהרה',
    toastCritical: 'התראת שגיאה',
    toastAction: 'התראה עם ביטול',
    toastSaved: 'התקציב נשמר',
    toastReview: '2 עסקאות ממתינות לבדיקה',
    toastFailed: 'הסנכרון מול ישראכרט נכשל',
    toastMoved: 'הועברו ₪250 למצרכים',
    undo: 'ביטול',
  },
});

const dialogSizes: readonly DialogSize[] = ['400', '480', '520', '720', 'large'];

export default function OverlaysSection() {
  const text = useText(texts);
  const [dialogSize, setDialogSize] = useState<DialogSize | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [floatingBar, setFloatingBar] = useState(false);
  const [budgetLimit, setBudgetLimit] = useState<number | null>(3200);

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <h3 className="text-small font-medium text-muted">{text.dialogs}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {dialogSizes.map((size) => (
            <Button key={size} variant="secondary" onClick={() => setDialogSize(size)}>
              {text.dialogLabel(size)}
            </Button>
          ))}
          <Button variant="critical" onClick={() => setConfirmOpen(true)}>
            {text.confirmTrigger}
          </Button>
          <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
            {text.drawerTrigger}
          </Button>
        </div>

        <Dialog
          open={dialogSize !== null}
          onOpenChange={(open) => {
            if (!open) setDialogSize(null);
          }}
          size={dialogSize ?? '480'}
          title={text.dialogTitle}
          description={text.dialogDescription}
          footer={
            <>
              <Button variant="quiet" onClick={() => setDialogSize(null)}>
                {text.cancel}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setDialogSize(null);
                  toasts.add({ title: text.toastSaved, type: 'positive' });
                }}
              >
                {text.save}
              </Button>
            </>
          }
        >
          <div className="grid gap-4 py-2">
            <Field label={text.budgetName}>
              <TextField defaultValue="Groceries" />
            </Field>
            <Field label={text.budgetLimit}>
              <MoneyInput label={text.budgetLimit} value={budgetLimit} onChange={setBudgetLimit} />
            </Field>
          </div>
        </Dialog>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={text.confirmTitle}
          consequence={text.confirmConsequence}
          confirmLabel={text.confirmAction}
          onConfirm={() => {
            setConfirmOpen(false);
            toasts.add({ title: text.confirmAction, type: 'critical' });
          }}
        />

        <Drawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          title={text.drawerTitle}
          footer={
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() => setDrawerOpen(false)}
            >
              {text.save}
            </Button>
          }
        >
          <p className="text-body text-muted">{text.drawerBody}</p>
        </Drawer>
      </div>

      <div className="grid gap-3">
        <h3 className="text-small font-medium text-muted">{text.inkBarSection}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <InkBar open placement="inline" label={text.unsavedChanges}>
            <InkBarButton>{text.discard}</InkBarButton>
            <InkBarButton variant="primary">{text.save}</InkBarButton>
          </InkBar>
          <InkBar
            open
            placement="inline"
            label={text.selectedCount}
            onClose={() => setFloatingBar(false)}
          >
            <InkBarButton variant="primary">{text.categorize}</InkBarButton>
          </InkBar>
          <Button variant="quiet" onClick={() => setFloatingBar((prev) => !prev)}>
            {text.toggleFloating}
          </Button>
        </div>
        <InkBar open={floatingBar} label={text.selectedCount} onClose={() => setFloatingBar(false)}>
          <InkBarButton variant="primary" onClick={() => setFloatingBar(false)}>
            {text.categorize}
          </InkBarButton>
        </InkBar>
      </div>

      <div className="grid gap-3">
        <h3 className="text-small font-medium text-muted">{text.toastsSection}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => toasts.add({ title: text.toastSaved })}>
            {text.toastPlain}
          </Button>
          <Button
            variant="secondary"
            onClick={() => toasts.add({ title: text.toastSaved, type: 'positive' })}
          >
            {text.toastPositive}
          </Button>
          <Button
            variant="secondary"
            onClick={() => toasts.add({ title: text.toastReview, type: 'warning' })}
          >
            {text.toastWarning}
          </Button>
          <Button
            variant="secondary"
            onClick={() => toasts.add({ title: text.toastFailed, type: 'critical' })}
          >
            {text.toastCritical}
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toasts.add({
                title: text.toastMoved,
                type: 'positive',
                actionProps: {
                  children: text.undo,
                  onClick: () => toasts.add({ title: text.undo }),
                },
              })
            }
          >
            {text.toastAction}
          </Button>
        </div>
      </div>
    </div>
  );
}
