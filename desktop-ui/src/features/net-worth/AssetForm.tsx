import { ASSET_TYPES, LIQUIDITY_TYPES, getAssetCategory } from '@shared/types';
import { useState } from 'react';
import { createAsset, updateAsset, type Asset, type CreateAssetInput } from '@/api/assets';
import type { NetWorthBank } from '@/api/net-worth';
import { formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Select } from '@/ui/Select';
import { Field } from '@/ui/Field';
import { Form, Input, Pick, Notes } from './Form';
import { useWrite } from './use-write';
import { texts } from './texts';

type Type = CreateAssetInput['type'];
function initialLiquidity(type: Type) {
  if (type === 'pension' || type === 'real_estate') return 'locked';
  if (type === 'keren_hishtalmut') return 'restricted';
  return 'liquid';
}
export function AssetForm({
  asset,
  banks,
  close,
}: {
  asset?: Asset;
  banks: NetWorthBank[];
  close: () => void;
}) {
  const t = useText(texts);
  const create = useWrite(createAsset);
  const update = useWrite(updateAsset);
  const [name, setName] = useState(asset?.name ?? '');
  const [type, setType] = useState<Type>(ASSET_TYPES.find((k) => k === asset?.type) ?? 'brokerage');
  const [currency, setCurrency] = useState(asset?.currency ?? 'ILS');
  const [liquidity, setLiquidity] = useState<(typeof LIQUIDITY_TYPES)[number]>(
    LIQUIDITY_TYPES.find((k) => k === asset?.liquidity) ?? 'liquid',
  );
  const [institution, setInstitution] = useState(asset?.institution ?? '');
  const [notes, setNotes] = useState(asset?.notes ?? '');
  const [bank, setBank] = useState(String(asset?.linkedAccountId ?? ''));
  const [value, setValue] = useState('');
  const [price, setPrice] = useState('');
  const brokerage = type === 'brokerage';
  const property = type === 'real_estate';
  function save() {
    const common = { name: name.trim(), type, currency, liquidity };
    const linkedAccountId = brokerage && bank ? Number(bank) : undefined;
    if (asset)
      return update({
        ...common,
        id: asset.id,
        linkedAccountId: linkedAccountId ?? null,
        notes: notes || null,
        institution: institution || null,
      });
    return create({
      ...common,
      institution,
      notes,
      linkedAccountId,
      initialValue: property && value ? Number(value) : undefined,
      initialCostBasis: property && price ? Number(price) : undefined,
    });
  }
  return (
    <Form title={asset ? t.edit : t.addAsset} close={close} submit={save} disabled={!name.trim()}>
      <Input name={t.name} value={name} set={setName} required />
      <div className="grid grid-cols-2 gap-3">
        <Pick
          name={t.type}
          value={type}
          choices={ASSET_TYPES.filter(
            (k) => !asset || getAssetCategory(k) === getAssetCategory(asset.type),
          )}
          set={(v) => {
            setType(v);
            setLiquidity(initialLiquidity(v));
            setBank('');
            setCurrency('ILS');
          }}
        />
        <Pick name={t.liquidity} choices={LIQUIDITY_TYPES} value={liquidity} set={setLiquidity} />
        <Input name={t.institution} value={institution} set={setInstitution} />
        {(brokerage || (property && !asset)) && (
          <Pick
            name={t.currency}
            choices={['ILS', 'USD', 'EUR', 'GBP']}
            value={currency}
            set={setCurrency}
          />
        )}
        {property && !asset && (
          <>
            <Input name={t.value} value={value} set={setValue} number unit={currency} />
            <Input name={t.purchase} value={price} set={setPrice} number unit="ILS" />
          </>
        )}
      </div>
      {brokerage && (
        <Field label={t.linked}>
          <Select
            label={t.linked}
            value={bank}
            onChange={setBank}
            options={[
              { value: '', label: t.none },
              ...banks.map((b) => ({
                value: String(b.id),
                label: b.name + ' · ' + formatAmountParts(b.balanceIls, 'ILS').text,
              })),
            ]}
          />
        </Field>
      )}
      <Notes value={notes} set={setNotes} />
    </Form>
  );
}
