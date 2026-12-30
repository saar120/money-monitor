import { todayInIsrael } from '@shared/dates';
import { useState } from 'react';
import { recordRentIncome, updateAssetValue, type Asset } from '@/api/assets';
import { useText } from '@/i18n/text';
import { DateField } from '@/ui/DateField';
import { Field } from '@/ui/Field';
import { Form, Input, Notes } from './Form';
import { useWrite } from './use-write';
import { texts } from './texts';

export function ValueForm({
  asset,
  rent,
  close,
}: {
  asset: Asset;
  rent: boolean;
  close: () => void;
}) {
  const t = useText(texts);
  const update = useWrite(updateAssetValue);
  const record = useWrite(recordRentIncome);
  const property = asset.type === 'real_estate';
  const [value, setValue] = useState(
    rent ? '' : String(asset.holdings.find((h) => h.type === 'balance')?.currentValue ?? ''),
  );
  const [contribution, setContribution] = useState('');
  const [date, setDate] = useState(todayInIsrael);
  const [notes, setNotes] = useState('');
  function save() {
    const common = { assetId: asset.id, date, notes };
    return rent
      ? record({ ...common, amount: Number(value) })
      : update({ ...common, currentValue: Number(value), contribution: Number(contribution) });
  }
  return (
    <Form
      title={rent ? t.recordRent : t.update}
      submit={save}
      close={close}
      unique={rent || Number(contribution) > 0}
      disabled={!value || !date || (property && Number(value) <= 0)}
    >
      <Input
        name={rent ? t.amount : t.value}
        value={value}
        set={setValue}
        number
        required
        positive={property}
        unit={asset.currency}
      />
      {!property && (
        <Input name={t.contribution} value={contribution} set={setContribution} number unit="ILS" />
      )}
      {rent && (
        <Field label={t.date}>
          <DateField label={t.date} value={date} onChange={setDate} />
        </Field>
      )}
      {(rent || !property) && <Notes value={notes} set={setNotes} />}
    </Form>
  );
}
