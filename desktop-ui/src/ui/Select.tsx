import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { popupClass, popupRowClass } from './popup';

const texts = defineText({
  en: { search: 'Search', empty: 'No matches' },
  he: { search: 'חיפוש', empty: 'אין התאמות' },
});

export interface Option<T extends string> {
  value: T;
  label: string;
  /** Optional mark, dot or glyph shown before the label. */
  icon?: ReactNode;
  disabled?: boolean;
}

export type SelectLook = 'field' | 'row' | 'bare';

const searchThreshold = 12;

const lookClasses: Record<SelectLook, string> = {
  field:
    'inline-flex h-8 min-w-0 items-center justify-between gap-2 px-2.5 text-start text-body control-field data-popup-open:bg-selected',
  row: 'inline-flex h-9 w-full min-w-0 items-center justify-between gap-3 rounded-control px-2.5 text-start text-body row-hover focus-ring-inset data-popup-open:bg-selected data-disabled:opacity-45',
  bare: 'inline-flex h-7 min-w-0 items-center justify-between gap-1.5 rounded-small px-2 text-start text-body text-muted hover:text-ink row-hover focus-ring-inset data-popup-open:bg-selected data-popup-open:text-ink data-disabled:opacity-45',
};

interface SelectProps<T extends string> {
  /** The name read aloud, when no visible label is attached. */
  label?: string;
  /** Visible leading label when `look="row"`. */
  rowLabel?: string;
  value: T | null;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  look?: SelectLook;
  /** Adds a search field inside the popup. Defaults to on from 12 options. */
  searchable?: boolean;
  searchPlaceholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}

export function Select<T extends string>(props: SelectProps<T>) {
  const {
    label,
    rowLabel,
    value,
    options,
    onChange,
    placeholder,
    look = 'field',
    searchable = options.length >= searchThreshold,
    searchPlaceholder,
    invalid = false,
    disabled = false,
    className,
  } = props;
  const selected = value !== null ? options.find((option) => option.value === value) : undefined;

  const root = (
    <BaseSelect.Root
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}
    >
      <BaseSelect.Trigger
        aria-label={label ?? rowLabel}
        aria-invalid={invalid || undefined}
        data-invalid={invalid || undefined}
        className={cn(lookClasses[look], className)}
      >
        {look === 'row' && rowLabel && <span className="shrink-0 text-muted">{rowLabel}</span>}
        <span
          className={cn(
            'inline-flex min-w-0 items-center gap-2',
            look === 'row' && 'ms-auto font-[550] text-ink',
          )}
        >
          {selected?.icon && <span className="shrink-0">{selected.icon}</span>}
          <span className="truncate">
            <BaseSelect.Value placeholder={placeholder}>
              {(current: T | null) => {
                if (current === null) {
                  return <span className="text-faint">{placeholder}</span>;
                }
                return selected?.label ?? current;
              }}
            </BaseSelect.Value>
          </span>
        </span>
        <BaseSelect.Icon className="shrink-0">
          <ChevronDown size={14} className={cn(look === 'bare' ? 'text-faint' : 'text-muted')} />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <SelectPopup
        options={options}
        searchable={searchable}
        searchPlaceholder={searchPlaceholder}
      />
    </BaseSelect.Root>
  );

  if (!searchable) return root;
  return <BaseSelect.FilterProvider autoHighlight>{root}</BaseSelect.FilterProvider>;
}

interface SelectButtonProps {
  /** The name read aloud, when no visible label is attached. */
  label?: string;
  rowLabel?: string;
  valueLabel: string;
  icon?: ReactNode;
  look?: SelectLook;
  open: boolean;
  listId?: string;
  className?: string;
  onOpen: (anchor: HTMLButtonElement) => void;
}

/** A light combobox button paired with a shared `SelectMenu`, avoiding one Select root per row. */
export function SelectButton(props: SelectButtonProps) {
  const {
    label,
    rowLabel,
    valueLabel,
    icon,
    look = 'bare',
    open,
    listId,
    className,
    onOpen,
  } = props;
  return (
    <button
      type="button"
      role="combobox"
      aria-label={label ?? rowLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      data-popup-open={open || undefined}
      onClick={(event) => onOpen(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          onOpen(event.currentTarget);
        }
      }}
      className={cn(lookClasses[look], className)}
    >
      {look === 'row' && rowLabel && <span className="shrink-0 text-muted">{rowLabel}</span>}
      <span
        className={cn(
          'inline-flex min-w-0 items-center gap-2',
          look === 'row' && 'ms-auto font-[550] text-ink',
        )}
      >
        {icon && <span className="shrink-0">{icon}</span>}
        <span className="truncate">{valueLabel}</span>
      </span>
      <span aria-hidden className="shrink-0">
        <ChevronDown size={14} className={cn(look === 'bare' ? 'text-faint' : 'text-muted')} />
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
  searchable?: boolean;
  searchPlaceholder?: string;
  onChange: (value: T) => void;
  onClose: () => void;
}

/** One shared option popup anchored to whichever `SelectButton` opened it. */
export function SelectMenu<T extends string>(props: SelectMenuProps<T>) {
  const {
    id,
    open,
    anchor,
    value,
    options,
    searchable = options.length >= searchThreshold,
    searchPlaceholder,
    onChange,
    onClose,
  } = props;

  const root = (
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
        searchable={searchable}
        searchPlaceholder={searchPlaceholder}
        // Without a Select.Trigger, Base UI has no trigger element to return focus to on close.
        finalFocus={() => (anchor?.isConnected ? anchor : false)}
      />
    </BaseSelect.Root>
  );

  if (!searchable) return root;
  return <BaseSelect.FilterProvider autoHighlight>{root}</BaseSelect.FilterProvider>;
}

interface SelectPopupProps<T extends string> {
  options: readonly Option<T>[];
  anchor?: HTMLElement | null;
  searchable?: boolean;
  searchPlaceholder?: string;
  finalFocus?: BaseSelect.Popup.Props['finalFocus'];
}

function SelectPopup<T extends string>({
  options,
  anchor,
  searchable = false,
  searchPlaceholder,
  finalFocus,
}: SelectPopupProps<T>) {
  const text = useText(texts);
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner
        anchor={anchor}
        sideOffset={4}
        alignItemWithTrigger={false}
        className="z-30"
      >
        <BaseSelect.Popup
          finalFocus={finalFocus}
          className={cn(
            popupClass,
            'min-w-[max(var(--anchor-width),11rem)] max-w-80 overflow-hidden',
          )}
        >
          {searchable && (
            <div className="relative flex items-center border-b border-line px-2.5 py-1">
              <Search size={13} aria-hidden className="pointer-events-none shrink-0 text-faint" />
              <BaseSelect.Input
                placeholder={searchPlaceholder ?? text.search}
                aria-label={searchPlaceholder ?? text.search}
                className="h-7 min-w-0 grow bg-transparent ps-2 text-body text-ink outline-none focus-visible:outline-none placeholder:text-faint"
              />
            </div>
          )}
          <BaseSelect.List className="max-h-[min(18rem,var(--available-height))] overflow-y-auto p-1.5">
            {options.map((option) => (
              <BaseSelect.Item
                key={option.value}
                value={option.value}
                label={option.label}
                disabled={option.disabled}
                className={cn(popupRowClass, 'grid grid-cols-[14px_1fr] gap-2')}
              >
                <BaseSelect.ItemIndicator className="grid place-items-center text-ink">
                  <Check size={13} strokeWidth={2.2} />
                </BaseSelect.ItemIndicator>
                <span className="col-start-2 flex min-w-0 items-center gap-2">
                  {option.icon && <span className="shrink-0">{option.icon}</span>}
                  <BaseSelect.ItemText className="truncate">{option.label}</BaseSelect.ItemText>
                </span>
              </BaseSelect.Item>
            ))}
            {searchable && (
              <BaseSelect.Empty className="px-2 py-3 text-center text-small text-muted empty:hidden">
                {text.empty}
              </BaseSelect.Empty>
            )}
          </BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}
