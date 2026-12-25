import { useSuspenseQuery } from '@tanstack/react-query';
import { ListFilter } from 'lucide-react';
import { accountQueries } from '@/api/accounts';
import { useCategoryOptions } from '@/domain/categories';
import { useOwnerOptions } from '@/domain/owners';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Field, inputClass } from '@/ui/Field';
import { Popover } from '@/ui/Popover';
import { Select, type Option } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { countFilters, noFilters, type ActivitySearch } from './search';
import { activityTexts } from './texts';

interface FiltersProps {
  search: ActivitySearch;
  onChange: (changes: Partial<ActivitySearch>) => void;
}

export function Filters({ search, onChange }: FiltersProps) {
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
      className="grid w-80 grid-cols-2 gap-3"
      trigger={
        <Button>
          <ListFilter size={14} />
          {text.filter}
          {count > 0 && <span className="text-accent">{count}</span>}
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

const everything = 'all';
