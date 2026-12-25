import { Toast } from '@base-ui/react/toast';
import { X } from 'lucide-react';
import { defineText, useText } from '@/i18n/text';
import { toasts } from './toast';

const texts = defineText({ en: { dismiss: 'Dismiss' }, he: { dismiss: 'סגירה' } });

/** Where messages from `toasts` appear. Rendered once, by the app. */
export function Toaster() {
  return (
    <Toast.Provider toastManager={toasts}>
      <Toast.Portal>
        <Toast.Viewport className="fixed end-6 bottom-6 z-20 flex w-80 flex-col gap-2">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function ToastList() {
  const text = useText(texts);
  return Toast.useToastManager().toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className="rounded-popup border border-line bg-raised p-3 shadow-popup transition-[opacity,translate] duration-200 ease-out data-ending-style:opacity-0 data-starting-style:translate-y-2 data-starting-style:opacity-0 motion-reduce:transition-none"
    >
      <Toast.Content className="flex items-start gap-2">
        <div className="grow">
          <Toast.Title className="font-medium" />
          <Toast.Description className="text-muted" />
        </div>
        <Toast.Action className="font-medium text-accent" />
        <Toast.Close aria-label={text.dismiss}>
          <X size={14} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}
