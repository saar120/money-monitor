import { Popover as BasePopover } from '@base-ui/react/popover';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useFormat } from '@/i18n/format';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import type { Month } from '@/lib/month';
import { MonthPicker } from './MonthPicker';
import { popupClass } from './popup';

const texts = defineText({
  en: { chooseMonth: 'Choose month' },
  he: { chooseMonth: 'בחירת חודש' },
});

const triggerLooks = {
  field: 'h-8 px-2.5 text-body control-field data-popup-open:bg-selected',
  quiet:
    'h-8 px-2.5 rounded-control text-body font-medium text-ink row-hover focus-ring data-popup-open:bg-selected',
  title:
    'h-8 px-2 rounded-control text-title text-ink row-hover focus-ring data-popup-open:bg-selected',
};

interface MonthMenuProps {
  month: Month;
  onChange: (month: Month) => void;
  min?: Month;
  max?: Month;
  look?: keyof typeof triggerLooks;
  label?: string;
  disabled?: boolean;
  className?: string;
}

/** Month picker with its own popover, year stepper, localized Hebrew/English names, and typed jump. */
export function MonthMenu({
  month,
  onChange,
  min,
  max,
  look = 'field',
  label,
  disabled = false,
  className,
}: MonthMenuProps) {
  const text = useText(texts);
  const format = useFormat();
  const [open, setOpen] = useState(false);

  function pick(candidate: Month) {
    onChange(candidate);
    setOpen(false);
  }

  return (
    <BasePopover.Root open={open} onOpenChange={setOpen}>
      <BasePopover.Trigger
        disabled={disabled}
        aria-label={label ?? text.chooseMonth}
        className={cn(
          'inline-flex items-center justify-between gap-2 whitespace-nowrap',
          triggerLooks[look],
          className,
        )}
      >
        <span>{format.month(month)}</span>
        <ChevronDown size={14} aria-hidden className="shrink-0 text-muted" />
      </BasePopover.Trigger>

      <BasePopover.Portal>
        <BasePopover.Positioner side="bottom" align="start" sideOffset={6} className="z-50">
          <BasePopover.Popup className={cn(popupClass, 'w-64 p-3')}>
            <BasePopover.Title className="sr-only">{label ?? text.chooseMonth}</BasePopover.Title>
            <MonthPicker month={month} min={min} max={max} onPick={pick} />
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
