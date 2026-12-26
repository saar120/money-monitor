import { categoryPalette } from '@shared/design/tokens';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type CSSProperties } from 'react';
import { createBudget, updateBudget, type BudgetPeriod, type BudgetProgress } from '@/api/budgets';
import type { Category } from '@/api/categories';
import { summaryQueries } from '@/api/summary';
import { CategoryMark } from '@/domain/CategoryMark';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Dialog } from '@/ui/Dialog';
import { MoneyInput } from '@/ui/MoneyInput';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { Tank } from './Tank';
import type { Item } from './Tanks';
import { checkCurrent, conflict } from './writes';
import { texts } from './texts';

interface Props {
  item?: Item;
  progress: BudgetProgress[];
  categories: Category[];
  endDate: string;
  onClose: () => void;
  onSaved: (period: BudgetPeriod) => void;
}
export function Editor({ item, progress, categories, endDate, onClose, onSaved }: Props) {
  const text = useText(texts);
  const budget = item?.budget;
  const [name, setName] = useState(budget?.name ?? '');
  const [amount, setAmount] = useState<number | null>(budget?.amount ?? null);
  const [color, setColor] = useState<string>(item?.look.color ?? categoryPalette[3]);
  const [period, setPeriod] = useState<BudgetPeriod>(budget?.period ?? 'monthly');
  const [enabled, setEnabled] = useState(budget?.alertEnabled ?? true);
  const [threshold, setThreshold] = useState(String(budget?.alertThreshold ?? 80));
  const [names, setNames] = useState(budget?.categoryNames ?? []);

  const [existing] = useState(() => new Set(progress.map((entry) => entry.budget.id)));
  const create = useMutation({
    ...createBudget,
    meta: { ...createBudget.meta, showsOwnError: true },
  });
  const edit = useMutation({
    ...updateBudget,
    onMutate: () => (budget ? checkCurrent(budget) : undefined),
    meta: { ...updateBudget.meta, showsOwnError: true },
  });
  const busy = create.isPending || edit.isPending;
  const invalidName = !name.trim() || name.trim().length > 100;
  const invalidAmount = amount === null || !Number.isFinite(amount) || amount <= 0;
  const level = Number(threshold);
  const invalidAlert =
    enabled && (!threshold || !Number.isInteger(level) || level < 0 || level > 100);
  const invalid =
    conflict(edit.error) || invalidName || invalidAmount || invalidAlert || !names.length;
  const startDate =
    period === 'monthly' ? endDate.slice(0, 7) + '-01' : endDate.slice(0, 4) + '-01-01';
  const flow = useQuery(summaryQueries.cashflowDetail({ startDate, endDate }));
  const spent = flow.data?.expenses.reduce(
    (sum, c) => (names.includes(c.category) ? sum + c.amount : sum),
    0,
  );
  function save() {
    if (invalid || busy) return;
    const body = {
      name: name.trim(),
      amount,
      period,
      color: budget?.color === null && color === item?.look.color ? undefined : color,
      alertEnabled: enabled,
      alertThreshold: enabled ? level : (budget?.alertThreshold ?? 80),
      categoryNames: names,
    };
    const onSuccess = () => onSaved(period);
    if (budget) edit.mutate({ ...body, id: budget.id }, { onSuccess });
    else {
      // A lost reply may have created it. The mutation refreshes progress even on failure.
      const saved =
        create.isError &&
        progress.some(
          ({ budget }) =>
            !existing.has(budget.id) &&
            budget.name === body.name &&
            budget.amount === amount &&
            budget.period === period &&
            budget.color === color &&
            budget.alertEnabled === enabled &&
            budget.alertThreshold === body.alertThreshold &&
            JSON.stringify(budget.categoryNames) === JSON.stringify(names),
        );
      if (saved) onSuccess();
      else create.mutate(body, { onSuccess });
    }
  }
  return (
    <Dialog
      open
      size="520"
      title={budget ? text.edit : text.add}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            {text.cancel}
          </Button>
          <Button form="budget-form" type="submit" variant="primary" busy={busy} disabled={invalid}>
            {budget ? text.save : text.create}
          </Button>
        </>
      }
    >
      <form
        noValidate
        id="budget-form"
        inert={busy}
        className="grid grid-cols-1 gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-6">
          <div className="grid grid-cols-1 gap-3">
            <TextField
              aria-label={text.name}
              placeholder={text.name}
              dir="auto"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={name && invalidName ? text.invalidName : undefined}
            />
            <div className="flex justify-between gap-1" role="group" aria-label={text.color}>
              {categoryPalette.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-label={k}
                  aria-pressed={color === k}
                  onClick={() => setColor(k)}
                  className="size-5 rounded-full bg-(--k) press-scale focus-ring aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-raised"
                  style={{ '--k': k } as CSSProperties}
                />
              ))}
            </div>
            <MoneyInput
              label={text.amount}
              value={amount}
              onChange={setAmount}
              allowNegative
              invalid={amount !== null && invalidAmount}
              className="h-12 text-figure-md [&_input]:text-figure-md"
            />
            {amount !== null && invalidAmount && (
              <p className="text-small text-critical">{text.invalidAmount}</p>
            )}
            <SegmentedControl<BudgetPeriod>
              role="radio"
              label={text.period}
              options={[
                { value: 'monthly', label: text.monthly },
                { value: 'yearly', label: text.yearly },
              ]}
              value={period}
              onChange={setPeriod}
            />
            <div className="flex items-center gap-2">
              <Switch label={text.alerts} checked={enabled} onChange={setEnabled} />
              {text.alerts}
              <div className="ms-auto w-24">
                <TextField
                  aria-label={text.threshold}
                  type="number"
                  dir="ltr"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  disabled={!enabled}
                  invalid={invalidAlert}
                  trailing="%"
                />
              </div>
            </div>
            {invalidAlert && <p className="text-small text-critical">{text.invalidAlert}</p>}
          </div>
          <Tank
            look={{ category: names[0] ?? name, label: name, color }}
            ratio={invalidAmount || spent === undefined ? 0 : spent / amount}
            instant
          >
            {enabled && (
              <span className="absolute inset-0">
                <span
                  className="pointer-events-none absolute inset-x-0 h-px bg-ink"
                  style={{
                    bottom: `calc(7px + (100% - 14px) * ${(invalidAlert ? 80 : level) / 100})`,
                  }}
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={invalidAlert ? 80 : level}
                  aria-label={text.threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="budget-alert absolute inset-0 h-full w-full cursor-ns-resize appearance-none bg-transparent focus-ring-inset [direction:rtl] [writing-mode:vertical-lr]"
                />
              </span>
            )}
          </Tank>
        </div>
        <CategoryChoices categories={categories} names={names} setNames={setNames} />
        {(create.isError || edit.isError) && (
          <p role="alert" className="text-critical">
            {conflict(edit.error) ? text.changed : text.saveError}
          </p>
        )}
      </form>
    </Dialog>
  );
}

function CategoryChoices({
  categories,
  names,
  setNames,
}: {
  categories: Category[];
  names: string[];
  setNames: (names: string[]) => void;
}) {
  const text = useText(texts);
  const [filter, setFilter] = useState('');
  const options = categories
    .filter((c) => !c.ignoredFromStats || names.includes(c.name))
    .map(({ name, label, color }) => ({ name, label, color }));
  for (const slug of names)
    if (!options.some((c) => c.name === slug))
      options.push({ name: slug, label: slug, color: null });
  const visible = options.filter((c) =>
    (c.name + ' ' + c.label).toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">
          {text.categories} · {names.length}
        </span>
        {(options.length > 8 || filter) && (
          <TextField
            aria-label={text.search}
            placeholder={text.search}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-44"
          />
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {visible.map((c) => (
          <Chip
            key={c.name}
            label={c.label}
            icon={<CategoryMark category={c.name} color={c.color} size={18} />}
            pressed={names.includes(c.name)}
            onPressedChange={(on) =>
              setNames(on ? [...names, c.name] : names.filter((n) => n !== c.name))
            }
          />
        ))}
        {!visible.length && <span className="text-muted">{text.none}</span>}
      </div>
    </div>
  );
}
