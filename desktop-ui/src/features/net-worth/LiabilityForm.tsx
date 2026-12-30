import { LIABILITY_TYPES } from '@shared/types';
import { useState } from 'react';
import {
  createLiability,
  updateLiability,
  deleteLiability,
  type Liability,
} from '@/api/liabilities';
import { useText } from '@/i18n/text';
import { DateField } from '@/ui/DateField';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Form, Input, Pick, Notes, Confirm } from './Form';
import { useWrite } from './use-write';
import { texts } from './texts';

export function LiabilityForm({ loan, close }: { loan?: Liability; close: () => void }) {
  const t = useText(texts);
  const create = useWrite(createLiability);
  const update = useWrite(updateLiability);
  const remove = useWrite(deleteLiability);
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState(loan?.name ?? '');
  const [type, setType] = useState<(typeof LIABILITY_TYPES)[number]>(
    LIABILITY_TYPES.find((k) => k === loan?.type) ?? 'loan',
  );
  const [currency, setCurrency] = useState(loan?.currency ?? 'ILS');
  const [original, setOriginal] = useState(String(loan?.originalAmount ?? ''));
  const [balance, setBalance] = useState(String(loan?.currentBalance ?? ''));
  const [interest, setInterest] = useState(String(loan?.interestRate ?? ''));
  const [start, setStart] = useState(loan?.startDate ?? '');
  const [notes, setNotes] = useState(loan?.notes ?? '');
  function save() {
    const common = {
      name: name.trim(),
      type,
      currency: currency.trim().toUpperCase(),
      originalAmount: Number(original),
      currentBalance: Number(balance || original),
    };
    const interestRate = interest ? Number(interest) : undefined;
    if (loan)
      return update({
        ...common,
        id: loan.id,
        interestRate: interestRate ?? null,
        startDate: start || null,
        notes: notes || null,
      });
    return create({ ...common, interestRate, startDate: start || undefined, notes });
  }
  if (loan && confirm)
    return (
      <Confirm
        name={loan.name}
        description={t.removeLoan}
        close={() => setConfirm(false)}
        submit={async () => {
          await remove(loan.id);
          close();
        }}
      />
    );
  return (
    <Form
      title={loan ? t.edit : t.addLoan}
      close={close}
      submit={save}
      disabled={!name.trim() || !currency.trim() || Number(original) <= 0}
      extra={
        loan && (
          <Button type="button" variant="critical" onClick={() => setConfirm(true)}>
            {t.remove}
          </Button>
        )
      }
    >
      <Input name={t.name} value={name} set={setName} required />
      <div className="grid grid-cols-2 gap-3">
        <Pick name={t.type} choices={LIABILITY_TYPES} value={type} set={setType} />
        <Input name={t.currency} value={currency} set={setCurrency} limit={10} />
        <Input name={t.original} value={original} set={setOriginal} number positive required />
        <Input name={t.remaining} value={balance} set={setBalance} number />
        <Input name={t.interest} value={interest} set={setInterest} number />
        <Field label={t.start}>
          <DateField label={t.start} value={start} onChange={setStart} clearable />
        </Field>
      </div>
      <Notes value={notes} set={setNotes} />
    </Form>
  );
}
