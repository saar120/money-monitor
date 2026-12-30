import { Menu as BaseMenu } from '@base-ui/react/menu';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { popupClass, popupRowClass } from './popup';

interface MenuProps {
  trigger: ReactElement;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

/** Drop-down action menu with icons, shortcuts, sections and critical items. */
export function Menu({
  trigger,
  children,
  open,
  onOpenChange,
  align = 'start',
  side = 'bottom',
  className,
}: MenuProps) {
  return (
    <BaseMenu.Root open={open} onOpenChange={onOpenChange}>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner side={side} align={align} sideOffset={4} className="z-50">
          <BaseMenu.Popup className={cn(popupClass, 'min-w-44 p-1.5', className)}>
            {children}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

interface MenuItemProps {
  children: ReactNode;
  icon?: ReactNode;
  /** Shortcut hint shown at the trailing edge (for example `⌘D`). */
  shortcut?: string;
  tone?: 'default' | 'critical';
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}

export function MenuItem({
  children,
  icon,
  shortcut,
  tone = 'default',
  disabled = false,
  onClick,
  className,
}: MenuItemProps) {
  return (
    <BaseMenu.Item
      disabled={disabled}
      onClick={onClick}
      className={cn(
        popupRowClass,
        tone === 'critical' ? 'text-critical data-highlighted:bg-critical/10' : 'text-ink',
        className,
      )}
    >
      {icon && (
        <span
          aria-hidden
          className={cn(
            'grid size-4 shrink-0 place-items-center',
            tone === 'critical' ? 'text-critical' : 'text-muted',
          )}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 grow truncate">{children}</span>
      {shortcut && (
        <kbd dir="ltr" className="ms-4 shrink-0 font-sans text-micro text-faint">
          {shortcut}
        </kbd>
      )}
    </BaseMenu.Item>
  );
}

export function MenuSection({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <BaseMenu.Group>
      {label && (
        <BaseMenu.GroupLabel className="px-2 pt-1.5 pb-1 text-micro text-faint">
          {label}
        </BaseMenu.GroupLabel>
      )}
      {children}
    </BaseMenu.Group>
  );
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="my-1.5 h-px bg-line" />;
}
