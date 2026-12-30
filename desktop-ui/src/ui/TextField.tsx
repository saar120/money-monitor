import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { inputClass } from './Field';

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'size'> {
  leading?: ReactNode;
  trailing?: ReactNode;
  invalid?: boolean;
  /** Optional inline error message rendered directly below the field. */
  error?: string;
}

/** Single-line text input on the quiet `fill` field surface. */
export function TextField({
  leading,
  trailing,
  invalid = false,
  error,
  disabled,
  className,
  id,
  'aria-describedby': describedBy,
  ...props
}: TextFieldProps) {
  const generatedId = useId();
  const errorId = error ? `${id ?? generatedId}-error` : undefined;
  const isInvalid = invalid || Boolean(error);
  const ariaDescribedBy = [describedBy, errorId].filter(Boolean).join(' ') || undefined;

  const field =
    leading || trailing ? (
      <div
        data-invalid={isInvalid || undefined}
        data-disabled={disabled || undefined}
        className={cn('flex h-8 items-center gap-2 px-2.5 control-field', className)}
      >
        {leading && <span className="shrink-0 text-faint">{leading}</span>}
        <input
          id={id}
          disabled={disabled}
          aria-invalid={isInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          className="h-full min-w-0 grow bg-transparent text-body text-ink outline-none select-text placeholder:text-faint"
          {...props}
        />
        {trailing && <span className="shrink-0">{trailing}</span>}
      </div>
    ) : (
      <input
        id={id}
        disabled={disabled}
        aria-invalid={isInvalid || undefined}
        aria-describedby={ariaDescribedBy}
        className={cn(inputClass, 'w-full', className)}
        {...props}
      />
    );

  if (!error) return field;
  return (
    <div className="grid grid-cols-1 gap-1">
      {field}
      <p id={errorId} role="alert" className="text-small text-critical">
        {error}
      </p>
    </div>
  );
}
