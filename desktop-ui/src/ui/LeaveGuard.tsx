import { defineText, useText } from '@/i18n/text';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';

type Props = {
  dirty: boolean;
  beforeUnload?: boolean;
  title: string;
  consequence: string;
  confirmLabel: string;
};

export function LeaveGuard({ dirty, beforeUnload = false, ...labels }: Props) {
  const router = useRouter();
  const [own] = useState(() => router.latestLocation.pathname);
  const blocker = useBlocker({
    // Once left, the page stays mounted until the next one is ready: it must not block Back then.
    shouldBlockFn: ({ current, next }) =>
      dirty && current.pathname === own && next.pathname !== own,
    enableBeforeUnload: dirty && beforeUnload,
    withResolver: true,
  });
  return (
    <ConfirmDialog
      {...labels}
      open={blocker.status === 'blocked'}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.();
      }}
      onConfirm={() => blocker.proceed?.()}
    />
  );
}

const labels = defineText({
  en: {
    title: 'Discard unsaved changes?',
    consequence: 'Your changes will be lost.',
    confirmLabel: 'Discard',
  },
  he: {
    title: 'למחוק את השינויים שלא נשמרו?',
    consequence: 'השינויים יאבדו.',
    confirmLabel: 'ביטול שינויים',
  },
});
export function DraftLeaveGuard({ dirty }: { dirty: boolean }) {
  const text = useText(labels);
  return <LeaveGuard dirty={dirty} beforeUnload {...text} />;
}
