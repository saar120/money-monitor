import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowUpDown, Check, ListFilter } from 'lucide-react';
import { accountQueries } from '@/api/accounts';
import { categoryQueries } from '@/api/categories';
import { useCategoryOptions } from '@/domain/categories';
import { useOwnerOptions } from '@/domain/owners';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Field, inputClass } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem } from '@/ui/Menu';
import { Popover } from '@/ui/Popover';
import { Select, type Option } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { countFilters, noFilters, type ActivitySearch } from './search';
import { activityTexts } from './texts';

const everything = 'all';

interface FiltersProps {
  search: ActivitySearch;
  onChange: (changes: Partial<ActivitySearch>) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Filters({ search, onChange, open, onOpenChange }: FiltersProps) {
  const text = useText(activityTexts);
  const { data: accounts } = useSuspenseQuery(accountQueries.all());
  const count = countFilters(search);
  const choices = {
    category: useCategoryOptions(),
    account: accounts.map(({ id, displayName }) => ({ value: String(id), label: displayName })),
    accountType: [
      { value: 'bank', label: text.bank },
      { value: 'credit_card', label: text.creditCard },
    ],
    owner: useOwnerOptions(search.owner),
    status: [
      { value: 'completed', label: text.completed },
      { value: 'pending', label: text.pending },
    ],
    direction: [
      { value: 'expense', label: text.spending },
      { value: 'income', label: text.income },
    ],
    inclusion: [
      { value: 'included', label: text.included },
      { value: 'ignored', label: text.excluded },
    ],
  } satisfies Partial<Record<keyof ActivitySearch, Option<string>[]>>;
  const labels = { ...text, inclusion: text.includeInReports };

  return (
    <Popover
      title={text.filter}
      open={open}
      onOpenChange={onOpenChange}
      className="grid w-80 grid-cols-2 gap-3"
      trigger={
        <Button size="bar" variant="secondary">
          <ListFilter size={14} aria-hidden className="text-muted" />
          <span>{text.filter}</span>
          {count > 0 && (
            <span className="inline-grid min-w-[18px] place-items-center rounded-full bg-ink px-1.5 text-micro font-semibold text-on-ink tabular-nums">
              {count}
            </span>
          )}
        </Button>
      }
    >
      {(Object.keys(choices) as (keyof typeof choices)[]).map((name) => (
        <Field key={name} label={labels[name]}>
          <Select
            label={labels[name]}
            value={String(search[name] ?? '') || everything}
            options={[{ value: everything, label: text.all }, ...choices[name]]}
            onChange={(value) =>
              // The route's schema checks every value on its way into the address.
              onChange({ [name]: value === everything ? undefined : value })
            }
          />
        </Field>
      ))}
      <Field label={text.needsReview}>
        <Switch
          label={text.needsReview}
          checked={search.review === 'needed'}
          onChange={(checked) => onChange({ review: checked ? 'needed' : undefined })}
        />
      </Field>
      <Field label={text.from}>
        <input
          type="date"
          value={search.startDate ?? ''}
          max={search.endDate}
          onChange={(event) => onChange({ startDate: event.target.value || undefined })}
          className={inputClass}
        />
      </Field>
      <Field label={text.to}>
        <input
          type="date"
          value={search.endDate ?? ''}
          min={search.startDate}
          onChange={(event) => onChange({ endDate: event.target.value || undefined })}
          className={inputClass}
        />
      </Field>
      <Button disabled={count === 0} className="col-span-full" onClick={() => onChange(noFilters)}>
        {text.clear}
      </Button>
    </Popover>
  );
}

interface ActiveFilterChipsProps {
  search: ActivitySearch;
  onChange: (changes: Partial<ActivitySearch>) => void;
  onOpenFilters?: () => void;
  className?: string;
}

/** Filters that show nowhere else on the page, as removable chips. A click opens the filters. */
export function ActiveFilterChips({
  search,
  onChange,
  onOpenFilters,
  className,
}: ActiveFilterChipsProps) {
  const text = useText(activityTexts);
  const { data: categories = [] } = useQuery(categoryQueries.all());
  const { data: accounts = [] } = useQuery(accountQueries.all());

  const chips: {
    key: string;
    label: string;
    value?: string;
    onRemove: () => void;
  }[] = [];

  if (search.category) {
    const label =
      search.category === uncategorized
        ? text.uncategorized
        : (categories.find((c) => c.name === search.category)?.label ?? search.category);
    chips.push({
      key: 'category',
      label: text.category,
      value: label,
      onRemove: () => onChange({ category: '' }),
    });
  }

  if (search.account) {
    const accountName =
      accounts.find((a) => a.id === search.account)?.displayName ?? String(search.account);
    chips.push({
      key: 'account',
      label: text.account,
      value: accountName,
      onRemove: () => onChange({ account: undefined }),
    });
  }

  if (search.accountType) {
    chips.push({
      key: 'accountType',
      label: text.accountType,
      value: search.accountType === 'bank' ? text.bank : text.creditCard,
      onRemove: () => onChange({ accountType: undefined }),
    });
  }

  if (search.status) {
    chips.push({
      key: 'status',
      label: text.status,
      value: search.status === 'pending' ? text.pending : text.completed,
      onRemove: () => onChange({ status: undefined }),
    });
  }

  if (search.direction) {
    chips.push({
      key: 'direction',
      label: text.direction,
      value: search.direction === 'income' ? text.income : text.spending,
      onRemove: () => onChange({ direction: undefined }),
    });
  }

  if (search.inclusion) {
    chips.push({
      key: 'inclusion',
      label: text.inReports,
      value: search.inclusion === 'ignored' ? text.excluded : text.included,
      onRemove: () => onChange({ inclusion: undefined }),
    });
  }

  if (chips.length === 0) return null;

  return (
    <div data-filter-chips="" className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {chips.map((chip) => (
        <Chip
          key={chip.key}
          label={chip.label}
          value={chip.value}
          onClick={onOpenFilters}
          onRemove={chip.onRemove}
        />
      ))}
      {chips.length >= 2 && (
        <button
          type="button"
          onClick={() => onChange(noFilters)}
          className="h-7 rounded-control px-2 text-small font-medium text-muted row-hover hover:text-ink focus-ring"
        >
          {text.clear}
        </button>
      )}
    </div>
  );
}

interface SortMenuProps {
  search: ActivitySearch;
  onChange: (changes: Partial<ActivitySearch>) => void;
}

type SortOption = {
  id: string;
  sort: ActivitySearch['sort'];
  order: ActivitySearch['order'];
  label: string;
};

/** Sort menu icon button at the end of the tool row. */
export function SortMenu({ search, onChange }: SortMenuProps) {
  const text = useText(activityTexts);
  const currentSort = search.sort ?? 'date';
  const currentOrder = search.order ?? 'desc';

  const options: SortOption[] = [
    { id: 'date-desc', sort: undefined, order: undefined, label: text.sortNewest },
    { id: 'date-asc', sort: 'date', order: 'asc', label: text.sortOldest },
    { id: 'amount-desc', sort: 'amount', order: undefined, label: text.sortAmountDesc },
    { id: 'amount-asc', sort: 'amount', order: 'asc', label: text.sortAmountAsc },
    { id: 'description-asc', sort: 'description', order: 'asc', label: text.sortDescriptionAsc },
    {
      id: 'description-desc',
      sort: 'description',
      order: undefined,
      label: text.sortDescriptionDesc,
    },
  ];

  const activeId = `${currentSort}-${currentOrder}`;
  const activeOption = options.find((opt) => opt.id === activeId) ?? options[0]!;
  const isCustomSort = activeId !== 'date-desc';

  return (
    <Menu
      align="end"
      trigger={
        <IconButton
          label={`${text.sort}: ${activeOption.label}`}
          size="bar"
          variant={isCustomSort ? 'secondary' : 'quiet'}
          tooltip={false}
          className={cn(isCustomSort && 'text-ink')}
        >
          <ArrowUpDown size={15} aria-hidden />
        </IconButton>
      }
    >
      {options.map((opt) => {
        const active = opt.id === activeId;
        return (
          <MenuItem
            key={opt.id}
            icon={active ? <Check size={13} strokeWidth={2.2} /> : <span className="size-3.5" />}
            onClick={() => onChange({ sort: opt.sort, order: opt.order })}
          >
            {opt.label}
          </MenuItem>
        );
      })}
    </Menu>
  );
}
