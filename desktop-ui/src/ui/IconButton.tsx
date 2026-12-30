import { cn } from '@/lib/cn';
import { Button, type ButtonProps } from './Button';
import { Tooltip } from './Tooltip';

const iconSizes = {
  md: 'size-[30px]',
  bar: 'size-8',
  lg: 'size-[38px]',
};

export interface IconButtonProps extends Omit<ButtonProps, 'keys'> {
  label: string;
  /** Shortcut shown beside the label in the tooltip. */
  keys?: string;
  /** Set `false` when the button already opens a popover or tooltip of its own. */
  tooltip?: boolean;
}

/** A square icon button whose accessible name also drives its tooltip. */
export function IconButton({
  label,
  keys,
  tooltip = true,
  variant = 'quiet',
  size = 'md',
  className,
  ...props
}: IconButtonProps) {
  const button = (
    <Button
      variant={variant}
      size={size}
      aria-label={label}
      className={cn(
        'px-0',
        variant === 'quiet' && 'text-muted hover:text-ink',
        iconSizes[size],
        className,
      )}
      {...props}
    />
  );

  if (!tooltip) return button;
  return (
    <Tooltip content={label} keys={keys}>
      {button}
    </Tooltip>
  );
}
