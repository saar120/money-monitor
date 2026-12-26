import { useState } from 'react';
import { CategoryMark } from '@/domain/CategoryMark';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { MoneyInput } from '@/ui/MoneyInput';
import { Select } from '@/ui/Select';
import { available, transfer } from './model';
import type { Item } from './Tanks';
import { texts } from './texts';

import type { Move } from './useMove';
export function MoveDialog({
  items,
  active,
  action,
  close,
}: {
  items: Item[];
  active: Item;
  action: Move;
  close: () => void;
}) {
  const text = useText(texts);
  const [source, setSource] = useState(active.budget.id);
  const [target, setTarget] = useState(items.find((i) => i !== active)?.budget.id);
  const [amount, setAmount] = useState<number | null>(null);
  const from = items.find((i) => i.budget.id === source);
  const to = items.find((i) => i.budget.id === target);
  if (!from || !to) return null;
  const max = available(from);
  const invalid = amount === null || amount <= 0 || amount > max;
  const options = items.map((i) => ({
    value: String(i.budget.id),
    label: i.budget.name,
    icon: <CategoryMark {...i.look} size={20} />,
  }));
  return (
    <Dialog
      open
      title={text.move}
      size="400"
      onOpenChange={(open) => {
        if (!open && !action.busy) close();
      }}
    >
      <form
        className="grid grid-cols-1 gap-3"
        inert={action.busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (invalid || action.busy) return;
          void action.move(transfer(from.budget, to.budget, amount)).then((saved) => {
            if (saved) close();
          });
        }}
      >
        <Select
          look="row"
          rowLabel={text.from}
          label={text.from}
          value={String(source)}
          options={options}
          onChange={(v) => {
            if (Number(v) === target) setTarget(source);
            setSource(Number(v));
          }}
        />
        <Select
          look="row"
          rowLabel={text.to}
          label={text.to}
          value={String(target)}
          options={options.filter((o) => Number(o.value) !== source)}
          onChange={(v) => setTarget(Number(v))}
        />
        <MoneyInput
          label={text.amount}
          value={amount}
          onChange={setAmount}
          invalid={amount !== null && invalid}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted">
            {text.available} <Amount value={max} />
          </span>
          <Button type="submit" variant="primary" disabled={invalid} busy={action.busy}>
            {text.move}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
