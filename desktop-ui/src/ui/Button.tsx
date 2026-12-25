import { Button as BaseButton } from '@base-ui/react/button';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const variants = {
  primary: 'bg-accent text-on-accent',
  secondary: 'border border-line bg-raised',
  quiet: 'hover:bg-panel',
};

interface ButtonProps extends Omit<ComponentProps<typeof BaseButton>, 'className'> {
  variant?: keyof typeof variants;
  className?: string;
}

export function Button({ variant = 'secondary', className, ...props }: ButtonProps) {
  return (
    <BaseButton
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 font-medium',
        'data-disabled:opacity-50',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

/** A button that shows only an icon, so it must have a name. */
export function IconButton({ label, className, ...props }: ButtonProps & { label: string }) {
  return (
    <Button
      variant="quiet"
      aria-label={label}
      className={cn('size-8 px-0', className)}
      {...props}
    />
  );
}
