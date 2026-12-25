import { Toast } from '@base-ui/react/toast';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { toasts } from './toast';

const texts = defineText({ en: { dismiss: 'Dismiss' }, he: { dismiss: 'סגירה' } });

/** Where messages from `toasts` appear, bottom centre of the panel. Rendered once, by the app. */
export function Toaster() {
  return (
    <Toast.Provider toastManager={toasts}>
      <Toast.Portal>
        <Toast.Viewport className="fixed bottom-5 start-1/2 z-50 flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2 outline-none rtl:translate-x-1/2">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function ToastGlyph({ type, priority }: { type?: string; priority?: string }) {
  if (type === 'positive') {
    return <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0 text-positive" />;
  }
  if (type === 'warning') {
    return <AlertTriangle size={16} aria-hidden className="mt-0.5 shrink-0 text-warning" />;
  }
  if (type === 'critical' || priority === 'high') {
    return <AlertCircle size={16} aria-hidden className="mt-0.5 shrink-0 text-critical" />;
  }
  return <Info size={16} aria-hidden className="mt-0.5 shrink-0 text-muted" />;
}

function ToastList() {
  const text = useText(texts);
  return Toast.useToastManager().toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className={cn(
        'rounded-popup bg-raised px-3.5 py-2.5 shadow-popup outline-none',
        'transition-[opacity,transform] duration-[220ms] ease-out motion-reduce:transition-opacity',
        'data-starting-style:translate-y-3 data-starting-style:opacity-0',
        'data-ending-style:translate-y-2 data-ending-style:opacity-0 data-ending-style:duration-120',
        'motion-reduce:data-starting-style:translate-y-0 motion-reduce:data-ending-style:translate-y-0',
      )}
    >
      <Toast.Content className="flex items-start gap-2.5">
        <ToastGlyph type={toast.type} priority={toast.priority} />
        <div className="min-w-0 grow">
          <Toast.Title className="text-body font-[550] text-ink" />
          <Toast.Description className="text-small text-muted" />
        </div>
        {toast.actionProps && (
          <Toast.Action className="inline-flex h-7 shrink-0 items-center rounded-small bg-fill px-2.5 text-small font-medium text-ink press-scale hover:bg-press focus-ring" />
        )}
        <Toast.Close
          aria-label={text.dismiss}
          className="grid size-6 shrink-0 place-items-center rounded-small text-muted press-scale hover:bg-hover hover:text-ink focus-ring"
        >
          <X size={14} aria-hidden />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}
