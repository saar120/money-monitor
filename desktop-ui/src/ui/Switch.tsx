import { Switch as BaseSwitch } from '@base-ui/react/switch';

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, checked, onChange }: SwitchProps) {
  return (
    <BaseSwitch.Root
      aria-label={label}
      checked={checked}
      onCheckedChange={onChange}
      className="flex h-5 w-9 rounded-full bg-line p-0.5 data-checked:bg-accent"
    >
      <BaseSwitch.Thumb className="size-4 rounded-full bg-canvas transition-transform duration-150 ease-snap data-checked:translate-x-4 motion-reduce:transition-none rtl:data-checked:-translate-x-4" />
    </BaseSwitch.Root>
  );
}
