import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { popupClass } from './popup';

export interface Option<T extends string> {
  value: T;
  label: string;
}

const triggerClass =
  'inline-flex h-8 min-w-0 items-center justify-between gap-2 rounded-control px-2 text-start border border-line bg-raised data-disabled:opacity-50';

interface SelectProps<T extends string> {
  /** The name read aloud, when no visible label is attached. */
  label?: string;
  value: T | null;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function Select<T extends string>(props: SelectProps<T>) {
  const { label, value, options, onChange, placeholder, disabled = false, className } = props;
  return (
    <BaseSelect.Root
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}
    >
      <BaseSelect.Trigger aria-label={label} className={cn(triggerClass, className)}>
        <span className="truncate">
          <BaseSelect.Value placeholder={placeholder} />
        </span>
        <BaseSelect.Icon>
          <ChevronsUpDown size={13} className="text-muted" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <SelectPopup options={options} />
    </BaseSelect.Root>
  );
}

interface SelectButtonProps {
  /** The name read aloud, when no visible label is attached. */
  label?: string;
  valueLabel: string;
  open: boolean;
  listId?: string;
  className?: string;
  onOpen: (anchor: HTMLButtonElement) => void;
}

/** A light combobox button paired with a shared `SelectMenu`, avoiding one Select root per row. */
export function SelectButton(props: SelectButtonProps) {
  const { label, valueLabel, open, listId, className, onOpen } = props;
  return (
    <button
      type="button"
      role="combobox"
      aria-label={label}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      onClick={(event) => onOpen(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          onOpen(event.currentTarget);
        }
      }}
      className={cn(triggerClass, className)}
    >
      <span className="truncate">{valueLabel}</span>
      <span aria-hidden>
        <ChevronsUpDown size={13} className="text-muted" />
      </span>
    </button>
  );
}

interface SelectMenuProps<T extends string> {
  id?: string;
  open: boolean;
  anchor: HTMLElement | null;
  value: T | null;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  onClose: () => void;
}

/** One shared option popup anchored to whichever `SelectButton` opened it. */
export function SelectMenu<T extends string>(props: SelectMenuProps<T>) {
  const { id, open, anchor, value, options, onChange, onClose } = props;
  return (
    <BaseSelect.Root
      id={id}
      items={options}
      open={open}
      value={value}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}
    >
      <SelectPopup
        options={options}
        anchor={anchor}
        // Without a Select.Trigger, Base UI has no trigger element to return focus to on close.
        finalFocus={() => (anchor?.isConnected ? anchor : false)}
      />
    </BaseSelect.Root>
  );
}

interface SelectPopupProps<T extends string> {
  options: readonly Option<T>[];
  anchor?: HTMLElement | null;
  finalFocus?: BaseSelect.Popup.Props['finalFocus'];
}

function SelectPopup<T extends string>({ options, anchor, finalFocus }: SelectPopupProps<T>) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner
        anchor={anchor}
        sideOffset={4}
        alignItemWithTrigger={false}
        className="z-10"
      >
        <BaseSelect.Popup
          finalFocus={finalFocus}
          className={cn(popupClass, 'min-w-(--anchor-width)')}
        >
          <BaseSelect.List className="max-h-(--available-height) overflow-y-auto p-1">
            {options.map((option) => (
              <BaseSelect.Item
                key={option.value}
                value={option.value}
                className="grid grid-cols-[1rem_1fr] items-center gap-2 rounded-small px-2 py-1.5 outline-none data-highlighted:bg-fill"
              >
                <BaseSelect.ItemIndicator>
                  <Check size={14} />
                </BaseSelect.ItemIndicator>
                <BaseSelect.ItemText className="col-start-2">{option.label}</BaseSelect.ItemText>
              </BaseSelect.Item>
            ))}
          </BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}
