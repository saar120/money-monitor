import { HOLDING_TYPES, holdingNeedsPrice } from '@shared/types';
import { useState } from 'react';
import { createHolding, updateHolding, type Holding, type Asset } from '@/api/assets';
import { useText } from '@/i18n/text';
import { Form, Input, Pick, Notes } from './Form';
import { useWrite } from './use-write';
import { texts } from './texts';

export function HoldingForm({
  asset,
  holding,
  rates,
  close,
}: {
  asset: Asset;
  holding?: Holding;
  rates: Record<string, number>;
  close: () => void;
}) {
  const t = useText(texts);
  const create = useWrite(createHolding);
  const update = useWrite(updateHolding);
  const coin = asset.type === 'crypto';
  const [name, setName] = useState(holding?.name ?? '');
  const [type, setType] = useState<(typeof HOLDING_TYPES)[number]>(
    HOLDING_TYPES.find((k) => k === holding?.type) ?? (coin ? 'crypto' : 'stock'),
  );
  const [currency, setCurrency] = useState(holding?.currency ?? (coin ? 'BTC' : asset.currency));
  const [quantity, setQuantity] = useState(String(holding?.quantity ?? ''));
  const [cost, setCost] = useState(String(holding?.costBasis ?? ''));
  const [price, setPrice] = useState(String(holding?.lastPrice ?? ''));
  const [notes, setNotes] = useState(holding?.notes ?? '');
  const code = currency.trim().toUpperCase();
  const unit = type === 'crypto' ? 'ILS' : code;
  const priced = holdingNeedsPrice(type, code, rates);
  function save() {
    const common = { quantity: Number(quantity), costBasis: Number(cost) };
    const lastPrice = priced && price ? Number(price) : undefined;
    if (holding)
      return update({
        ...common,
        id: holding.id,
        lastPrice: priced ? (lastPrice ?? null) : undefined,
        notes: notes || null,
      });
    return create({
      ...common,
      assetId: asset.id,
      name: name.trim(),
      type,
      currency: code,
      lastPrice,
      notes,
    });
  }
  return (
    <Form
      title={holding ? holding.name : coin ? t.addCoin : t.addHolding}
      close={close}
      submit={save}
      disabled={!name.trim() || !code || !quantity}
    >
      {!holding && <Input name={t.name} value={name} set={setName} required />}
      <div className="grid grid-cols-2 gap-3">
        {!holding && (
          <>
            {!coin && <Pick name={t.type} value={type} choices={HOLDING_TYPES} set={setType} />}
            <Input
              name={coin ? t.ticker : t.currency}
              value={currency}
              set={setCurrency}
              limit={10}
            />
          </>
        )}
        <Input name={t.quantity} value={quantity} set={setQuantity} number required />
        <Input name={t.cost} value={cost} set={setCost} number unit={unit} />
        {priced && <Input name={t.price} value={price} set={setPrice} number unit={unit} />}
      </div>
      <Notes value={notes} set={setNotes} />
    </Form>
  );
}
