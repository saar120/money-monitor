import { getAssetCategory } from '@shared/types';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { assetQueries, deleteMovement, type Asset, type Movement } from '@/api/assets';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { Section, LoadFailed } from '@/ui/Section';
import { SkeletonRow } from '@/ui/Skeleton';
import { Confirm } from './Form';
import { useWrite } from './use-write';
import { MovementForm } from './MovementForm';
import { texts, label } from './texts';

export function Movements({ asset, editing }: { asset: Asset; editing: boolean }) {
  const t = useText(texts);
  const [record, setRecord] = useState(false);
  const category = getAssetCategory(asset.type);
  const simple = category === 'simple_value';
  const rent = category === 'real_estate';
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">{simple ? t.contributions : rent ? t.rent : t.movements}</h2>
        {!simple && !rent && !editing && (
          <Button onClick={() => setRecord(true)}>{t.record}</Button>
        )}
      </div>
      <Entries asset={asset} editing={editing} offset={0} seen={[]} />
      {record && <MovementForm asset={asset} close={() => setRecord(false)} />}
    </section>
  );
}

function Entries({
  asset,
  editing,
  offset,
  seen,
}: {
  asset: Asset;
  editing: boolean;
  offset: number;
  seen: (number | null)[];
}) {
  const t = useText(texts);
  const format = useFormat();
  const [more, setMore] = useState(false);
  const [undo, setUndo] = useState<Movement | null>(null);
  const remove = useWrite(deleteMovement);
  const query = useSuspenseQuery(assetQueries.movements(asset.id, offset ? { offset } : {}));
  const { movements, total } = query.data;
  const ids = movements.map((m) => m.holdingId);
  return (
    <>
      {query.isError && <LoadFailed onRetry={() => void query.refetch()} />}
      {!total && <p className="py-6 text-muted">{t.empty}</p>}
      {movements.map((m, i) => {
        const simple = m.type === 'contribution' || m.type === 'rent_income';
        const Glyph = m.quantity < 0 ? ArrowUpRight : ArrowDownLeft;
        const canUndo =
          !simple &&
          !editing &&
          (m.holdingId === null || (!seen.includes(m.holdingId) && ids.indexOf(m.holdingId) === i));
        return (
          <div
            key={m.id}
            data-movement={m.type}
            className="flex min-h-12 flex-wrap items-center gap-x-5 gap-y-1 py-1"
          >
            <Glyph size={16} className="text-muted" />
            <div className="min-w-0 flex-1">
              {!simple && <Name>{m.holdingName ?? t.general}</Name>}
              <Name className="text-small text-muted">
                {simple ? m.notes : label(t.types, m.type)}
              </Name>
              {!simple && m.notes && <Name className="text-muted">{m.notes}</Name>}
            </div>
            {simple ? (
              <Amount value={m.quantity} currency={m.currency} />
            ) : (
              <bdi dir="ltr">
                {m.quantity > 0 ? '+' : ''}
                {m.quantity} {m.currency}
              </bdi>
            )}
            {m.pricePerUnit !== null && (
              <Amount
                value={m.pricePerUnit}
                currency={asset.type === 'crypto' ? 'ILS' : m.currency}
              />
            )}
            {m.sourceAmount !== null && !(simple && m.currency === 'ILS') && (
              <Amount value={m.sourceAmount} currency={m.sourceCurrency ?? 'ILS'} />
            )}
            <time dateTime={m.date} className="min-w-24 text-end text-muted">
              {format.date(m.date)}
            </time>
            {!simple && (
              <div className="w-20">
                {canUndo && (
                  <Button variant="quiet" onClick={() => setUndo(m)}>
                    {t.undo}
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {offset + movements.length < total &&
        (more ? (
          <Section loading={<SkeletonRow />}>
            <Entries asset={asset} editing={editing} offset={offset + 50} seen={seen.concat(ids)} />
          </Section>
        ) : (
          <Button onClick={() => setMore(true)}>{t.load}</Button>
        ))}
      {undo && (
        <Confirm
          name={undo.holdingName ?? t.general}
          description={`${label(t.types, undo.type)} · ${undo.quantity} ${undo.currency}`}
          close={() => setUndo(null)}
          submit={() => remove(undo.id)}
        />
      )}
    </>
  );
}
