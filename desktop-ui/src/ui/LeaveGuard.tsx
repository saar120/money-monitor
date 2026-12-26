import { useBlocker } from '@tanstack/react-router';
import { ConfirmDialog } from './ConfirmDialog';

type Props = {
  dirty: boolean;
  beforeUnload?: boolean;
  title: string;
  consequence: string;
  confirmLabel: string;
};

export function LeaveGuard({ dirty, beforeUnload = false, ...labels }: Props) {
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => dirty && current.pathname !== next.pathname,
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
