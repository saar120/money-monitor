import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

const paddings = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

interface ObjectCardProps extends ComponentProps<'div'> {
  padding?: keyof typeof paddings;
  children: ReactNode;
}

/** Raised surface, only for objects with an identity: details, the calendar, a card. */
export function ObjectCard({ padding = 'md', className, children, ...props }: ObjectCardProps) {
  return (
    <div
      className={cn('rounded-object bg-raised shadow-object', paddings[padding], className)}
      {...props}
    >
      {children}
    </div>
  );
}
