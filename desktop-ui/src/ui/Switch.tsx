import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { cn } from '@/lib/cn';

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Switch({ label, checked, onChange, disabled = false, className }: SwitchProps) {
  return (
    <BaseSwitch.Root
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      className={cn(
        'inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-press p-0.5 transition-colors duration-150 ease-out focus-ring',
        'data-checked:bg-accent data-disabled:opacity-45 motion-reduce:transition-none',
        className,
      )}
    >
      <BaseSwitch.Thumb className="size-4 rounded-full bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.25)] transition-transform duration-150 ease-out data-checked:translate-x-4 motion-reduce:transition-none dark:bg-ink rtl:data-checked:-translate-x-4" />
    </BaseSwitch.Root>
  );
}
