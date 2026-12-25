import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/** Quiet, centered empty state with an optional icon and single primary action. */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 px-6 py-14 text-center',
        className,
      )}
    >
      {icon && (
        <div
          aria-hidden
          className="mb-1 grid size-10 place-items-center rounded-tile bg-fill text-muted squircle"
        >
          {icon}
        </div>
      )}
      <p className="text-title text-ink">{title}</p>
      {description && <p className="max-w-xs text-body text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
