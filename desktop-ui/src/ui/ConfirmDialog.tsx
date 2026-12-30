import { AlertDialog } from '@base-ui/react/alert-dialog';
import type { ReactElement, ReactNode } from 'react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { Button } from './Button';

const texts = defineText({
  en: { cancel: 'Cancel' },
  he: { cancel: 'ביטול' },
});

interface ConfirmDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement;
  /** Names the thing being acted on (for example "Delete Isracard •••• 4580?"). */
  title: string;
  /** Explains what is lost or cannot be undone. */
  consequence: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** `critical` uses the solid critical button reserved for destructive confirmations. */
  tone?: 'critical' | 'default';
  busy?: boolean;
  onConfirm: () => void;
}

/** Alert dialog for actions that lose data or cannot be undone. */
export function ConfirmDialog({
  open,
  onOpenChange,
  trigger,
  title,
  consequence,
  confirmLabel,
  cancelLabel,
  tone = 'critical',
  busy = false,
  onConfirm,
}: ConfirmDialogProps) {
  const text = useText(texts);
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <AlertDialog.Trigger render={trigger} />}
      <AlertDialog.Portal>
        <AlertDialog.Backdrop
          className={cn(
            'fixed inset-0 z-40 bg-[rgb(14_15_18/0.24)] dark:bg-[rgb(0_0_0/0.56)]',
            'transition-opacity duration-200 ease-out motion-reduce:transition-opacity',
            'data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-120',
          )}
        />
        <AlertDialog.Viewport className="fixed inset-0 z-40 grid place-items-center p-4">
          <AlertDialog.Popup
            className={cn(
              'w-[min(400px,calc(100vw-2rem))] rounded-object bg-raised p-6 shadow-object outline-none',
              'transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-opacity',
              'data-starting-style:translate-y-2 data-starting-style:scale-[0.97] data-starting-style:opacity-0',
              'data-ending-style:translate-y-2 data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-ending-style:duration-120',
              'motion-reduce:data-starting-style:translate-y-0 motion-reduce:data-starting-style:scale-100',
              'motion-reduce:data-ending-style:translate-y-0 motion-reduce:data-ending-style:scale-100',
            )}
          >
            <AlertDialog.Title className="text-heading text-ink">{title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-body text-muted">
              {consequence}
            </AlertDialog.Description>
            <div className="mt-6 flex items-center justify-end gap-2">
              <AlertDialog.Close
                render={
                  <Button variant="secondary" disabled={busy}>
                    {cancelLabel ?? text.cancel}
                  </Button>
                }
              />
              <Button
                variant={tone === 'critical' ? 'criticalSolid' : 'primary'}
                busy={busy}
                onClick={onConfirm}
              >
                {confirmLabel}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
