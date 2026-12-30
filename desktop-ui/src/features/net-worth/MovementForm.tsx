import { todayInIsrael } from '@shared/dates';
import { useState } from 'react';
import { createMovement, type Asset } from '@/api/assets';
import { useText } from '@/i18n/text';
import { DateField } from '@/ui/DateField';
import { Field } from '@/ui/Field';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Select } from '@/ui/Select';
import { Form, Input, Notes } from './Form';
import { useWrite } from './use-write';
import { texts } from './texts';

const kinds = ['buy', 'sell', 'deposit', 'withdrawal', 'dividend'] as const;
export function MovementForm({ asset, close }: { asset: Asset; close: () => void }) {
  const t = useText(texts);
  const create = useWrite(createMovement);
  const coin = asset.type === 'crypto';
  const [type, setType] = useState<(typeof kinds)[number]>('buy');
  const [id, setId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [source, setSource] = useState('');
  const [code, setCode] = useState(asset.currency);
  const [sourceCode, setSourceCode] = useState('ILS');
  const [date, setDate] = useState(todayInIsrael);
  const [notes, setNotes] = useState('');
  const holding = asset.holdings.find((h) => String(h.id) === id);
  const currency = holding?.currency ?? code.trim().toUpperCase();
  const priced =
    holding &&
    ['stock', 'etf', 'fund_units', 'crypto'].includes(holding.type) &&
    (type === 'buy' || type === 'sell');
  const outgoing = type === 'sell' || type === 'withdrawal';
  const cashFlow = type === 'deposit' || type === 'withdrawal';
  const inShekels = asset.currency !== 'ILS' || (cashFlow && currency !== 'ILS');
  const requirePaid = cashFlow && currency !== 'ILS';
  function save() {
    return create({
      assetId: asset.id,
      holdingId: holding?.id,
      date,
      type,
      quantity: Number(quantity) * (outgoing ? -1 : 1),
      currency,
      pricePerUnit: priced ? Number(price) : undefined,
      sourceAmount: !coin && source ? Number(source) : undefined,
      sourceCurrency: !coin && source ? (inShekels ? 'ILS' : sourceCode.toUpperCase()) : undefined,
      notes,
    });
  }
  return (
    <Form
      title={t.record}
      close={close}
      submit={save}
      unique
      disabled={
        !date ||
        !currency ||
        Number(quantity) <= 0 ||
        (priced && Number(price) <= 0) ||
        (requirePaid && !source)
      }
    >
      <SegmentedControl
        role="radio"
        label={t.type}
        options={(coin ? kinds.slice(0, 2) : kinds).map((value) => ({
          value,
          label: t.types[value],
        }))}
        value={type}
        onChange={setType}
      />
      <Field label={t.holding}>
        <Select
          label={t.holding}
          value={id}
          onChange={setId}
          options={[
            { value: '', label: t.general },
            ...asset.holdings.map((h) => ({ value: String(h.id), label: h.name })),
          ]}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t.date}>
          <DateField label={t.date} value={date} onChange={setDate} />
        </Field>
        <Input
          name={t.quantity}
          value={quantity}
          set={setQuantity}
          number
          positive
          required
          unit={holding?.currency}
        />
        {!holding && <Input name={t.currency} value={code} set={setCode} limit={10} />}
        {priced && (
          <Input
            name={t.price}
            value={price}
            set={setPrice}
            number
            positive
            required
            unit={holding.type === 'crypto' ? 'ILS' : currency}
          />
        )}
        {!coin && (
          <>
            <Input
              name={inShekels ? t.paidIls : t.source}
              value={source}
              set={setSource}
              number
              positive
              required={requirePaid}
            />
            {!inShekels && (
              <Input name={t.sourceCurrency} value={sourceCode} set={setSourceCode} limit={10} />
            )}
          </>
        )}
      </div>
      {outgoing && holding && Number(quantity) > holding.quantity && (
        <p role="status" data-available="" className="text-warning">
          {t.available}: <bdi dir="ltr">{holding.quantity}</bdi>
        </p>
      )}
      <Notes value={notes} set={setNotes} />
    </Form>
  );
}
