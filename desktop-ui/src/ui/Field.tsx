import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface FieldProps {
  label: string;
  /** Optional trailing element beside the label (for example `SavedMark`). */
  trailing?: ReactNode;
  /** Single-line validation message shown under the control. */
  error?: string;
  /** Explicit `for` target when the field wraps a composite control with multiple inputs/buttons. */
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

/** A visible label over one control, with an optional single-line error underneath. */
export function Field({ label, trailing, error, htmlFor, className, children }: FieldProps) {
  const header = (
    <span className="flex items-center justify-between gap-2 text-small font-medium text-muted">
      <span>{label}</span>
      {trailing}
    </span>
  );

  if (htmlFor) {
    return (
      <div className={cn('grid grid-cols-1 gap-1.5', className)}>
        <label htmlFor={htmlFor} className="block">
          {header}
        </label>
        {children}
        {error && (
          <p role="alert" className="text-small text-critical">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <label className={cn('grid grid-cols-1 gap-1.5', className)}>
      {header}
      {children}
      {error && (
        <p role="alert" className="text-small text-critical">
          {error}
        </p>
      )}
    </label>
  );
}

/** Shared single-line field look: 32 high, quiet `fill`, no resting border, focus ring, critical hairline on invalid. */
export const inputClass = 'h-8 px-2.5 text-body select-text control-field placeholder:text-faint';
