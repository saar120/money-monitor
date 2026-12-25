import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface GroupedRowsProps {
  /** Optional caption rendered above the group. */
  title?: string;
  children: ReactNode;
  className?: string;
}

/** Settings-style container separating rows with subtle hairlines. */
export function GroupedRows({ title, children, className }: GroupedRowsProps) {
  return (
    <div className={cn('grid grid-cols-1 gap-2', className)}>
      {title && <h3 className="px-1 text-small font-medium text-muted">{title}</h3>}
      <div className="divide-y divide-line overflow-hidden rounded-card bg-raised shadow-[0_0_0_var(--hair)_var(--line)]">
        {children}
      </div>
    </div>
  );
}

interface GroupRowProps {
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  trailing?: ReactNode;
  /** Makes the whole row interactive and appends a trailing chevron when `chevron` is not `false`. */
  onClick?: () => void;
  chevron?: boolean;
  disabled?: boolean;
  className?: string;
}

export function GroupRow({
  label,
  description,
  icon,
  trailing,
  onClick,
  chevron = Boolean(onClick),
  disabled = false,
  className,
}: GroupRowProps) {
  const content = (
    <>
      {icon && (
        <span aria-hidden className="grid size-5 shrink-0 place-items-center text-muted">
          {icon}
        </span>
      )}
      <div className="min-w-0 grow">
        <div className="truncate text-body font-medium text-ink">{label}</div>
        {description && <div className="truncate text-small text-muted">{description}</div>}
      </div>
      {trailing && <div className="flex shrink-0 items-center gap-2 text-muted">{trailing}</div>}
      {chevron && (
        <ChevronRight size={15} aria-hidden className="shrink-0 text-faint rtl:rotate-180" />
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-start row-hover focus-ring-inset disabled:opacity-45',
          className,
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={cn(
        'flex min-h-12 items-center gap-3 px-4 py-2.5',
        disabled && 'opacity-45',
        className,
      )}
    >
      {content}
    </div>
  );
}
