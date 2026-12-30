import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/**
 * A name in any language on one line. It starts where the page starts, and when it is too long it
 * loses its own end: the left side of a Hebrew name, also on an English page.
 */
export function Name({ className, children, ...props }: ComponentProps<'span'>) {
  return (
    <span className={cn('flex min-w-0', className)} {...props}>
      <bdi className="truncate">{children}</bdi>
    </span>
  );
}
