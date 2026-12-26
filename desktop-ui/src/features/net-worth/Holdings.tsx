import { DraftLeaveGuard } from '@/ui/LeaveGuard';
import { holdingNeedsPrice } from '@shared/types';
import { Ellipsis } from 'lucide-react';
import { useState, useEffect } from 'react';
import {
  deleteHolding,
  saveHoldingPrices,
  assetQueries,
  type Asset,
  type Holding,
} from '@/api/assets';
import { useCommand } from '@/api/command';
import { ApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { InkBar, InkBarButton } from '@/ui/InkBar';
import { Menu, MenuItem } from '@/ui/Menu';
import { Name } from '@/ui/Name';
import { Strip } from '@/ui/Strip';
import { TextField } from '@/ui/TextField';
import { Confirm } from './Form';
import { useWrite } from './use-write';
import { HoldingForm } from './HoldingForm';
import { texts, label } from './texts';

interface Props {
  asset: Asset;
  rates: Record<string, number>;
  ils: boolean;
  editing: boolean;
  done: () => void;
}
interface Draft {
  quantity?: string;
  price?: string;
}

export function Holdings({ asset, rates, ils, editing, done }: Props) {
  const t = useText(texts);
  const [dialog, setDialog] = useState<{ holding?: Holding; remove?: boolean } | null>(null);
  const close = () => setDialog(null);
  const remove = useWrite(deleteHolding);
  const coin = asset.type === 'crypto';
  const [base, setBase] = useState(asset.holdings);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const command = useCommand(saveHoldingPrices);
  const frozen = command.isPending || command.isOutcomeUnknown;
  const conflict = command.error instanceof ApiError && command.error.status === 409;
  const rows = editing ? base : asset.holdings;
  const updates = base.flatMap((h) => {
    const draft = drafts[h.id];
    if (!draft) return [];
    const quantity = Number(draft.quantity ?? h.quantity);
    const lastPrice =
      draft.price === undefined ? h.lastPrice : draft.price === '' ? null : Number(draft.price);
    return quantity === h.quantity && lastPrice === h.lastPrice
      ? []
      : [{ id: h.id, expectedVersion: h.resourceVersion, quantity, lastPrice }];
  });
  const invalid = updates.some(
    (u) => drafts[u.id]?.quantity === '' || u.quantity < 0 || (u.lastPrice ?? 0) < 0,
  );
  /** After a conflict the table shows the saved numbers beside the typed ones. */
  async function showCurrent() {
    const current = await queryClient
      .query({ ...assetQueries.detail(asset.id), staleTime: 0 })
      .catch(() => null);
    if (current) setBase(current.holdings);
  }
  function save() {
    if (invalid || !updates.length) return;
    command.mutate(
      { assetId: asset.id, updates },
      {
        onSuccess: done,
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) void showCurrent();
        },
      },
    );
  }
  useEffect(() => {
    if (!editing) return;
    function keys(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === 's') {
        event.preventDefault();
        save();
      }
      if (event.key === 'Escape' && !frozen) done();
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  function input(h: Holding, key: 'quantity' | 'price') {
    const value =
      drafts[h.id]?.[key] ?? String(key === 'quantity' ? h.quantity : (h.lastPrice ?? ''));
    return (
      <div className="ms-auto w-28">
        <TextField
          aria-label={(key === 'quantity' ? t.quantity : t.price) + ': ' + h.name}
          dir="ltr"
          type="number"
          min={0}
          step="any"
          className="text-end"
          disabled={frozen}
          value={value}
          data-column={key}
          onKeyDown={(event) => {
            if (event.key !== 'Tab') return;
            const inputs = Array.from(
              event.currentTarget
                .closest('section')
                ?.querySelectorAll<HTMLInputElement>('[data-column]') ?? [],
            );
            const order = inputs
              .filter((i) => i.dataset.column === 'quantity')
              .concat(inputs.filter((i) => i.dataset.column === 'price'));
            const next = order[order.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)];
            if (next) {
              event.preventDefault();
              next.focus();
              next.select();
            }
          }}
          onChange={(e) =>
            setDrafts({ ...drafts, [h.id]: { ...drafts[h.id], [key]: e.target.value } })
          }
        />
        {conflict && (
          <div className="text-small text-muted">
            {t.current} {key === 'quantity' ? h.quantity : h.lastPrice}
          </div>
        )}
      </div>
    );
  }
  return (
    <section className="my-7">
      <DraftLeaveGuard dirty={editing && updates.length > 0} />
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{coin ? t.coins : t.holdings}</h2>
        {!editing && (
          <Button variant="quiet" onClick={() => setDialog({})}>
            {coin ? t.addCoin : t.addHolding}
          </Button>
        )}
      </div>
      {command.error && (
        <div data-prices-error="">
          <Strip tone="critical" role="alert">
            {conflict ? t.conflict : command.isOutcomeUnknown ? t.retry : command.error.message}
          </Strip>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-end tabular-nums">
          <thead className="sticky top-0 bg-canvas text-small text-muted">
            <tr>
              {[t.name, t.quantity, t.price, t.value, t.cost, t.profit, ''].map((name) => (
                <th
                  key={name}
                  className="h-8 px-1.5 text-end font-medium whitespace-nowrap first:ps-0 first:text-start"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => {
              const unit = h.type === 'crypto' ? 'ILS' : h.currency;
              const currency = ils || h.type === 'crypto' ? 'ILS' : unit;
              const priced = holdingNeedsPrice(h.type, h.currency, rates);
              const price = priced ? h.lastPrice : h.type === 'crypto' ? rates[h.currency] : null;
              return (
                <tr
                  key={h.id}
                  data-holding=""
                  className="h-11 text-end hover:bg-hover [&>td]:px-1.5"
                >
                  <th className="max-w-44 text-start font-medium">
                    <Name title={h.name}>{h.name}</Name>
                    <Name className="text-small text-muted">
                      {coin ? h.currency : label(t.types, h.type)}
                    </Name>
                  </th>
                  <td>{editing ? input(h, 'quantity') : <bdi dir="ltr">{h.quantity}</bdi>}</td>
                  <td>
                    {editing && priced ? (
                      input(h, 'price')
                    ) : price != null ? (
                      <Amount value={price} currency={unit} />
                    ) : h.stale ? (
                      t.missingPrice
                    ) : null}
                  </td>
                  <td data-currency={currency}>
                    {!h.stale && (
                      <Amount
                        value={currency === 'ILS' ? h.currentValueIls : h.currentValue}
                        currency={currency}
                      />
                    )}
                  </td>
                  <td>
                    <Amount value={h.costBasis} currency={unit} />
                  </td>
                  <td>
                    {!h.stale && (
                      <>
                        <Amount
                          value={h.gainLoss}
                          currency={unit}
                          sign="always"
                          tone={h.gainLoss > 0 ? 'positive' : 'default'}
                        />
                        {h.gainLossPercent !== null && (
                          <div className="text-small text-muted" dir="ltr">
                            {h.gainLossPercent.toFixed(1)}%
                          </div>
                        )}
                      </>
                    )}
                  </td>
                  <td>
                    {!editing && (
                      <Menu
                        align="end"
                        trigger={
                          <IconButton label={t.more + ' ' + h.name}>
                            <Ellipsis size={16} />
                          </IconButton>
                        }
                      >
                        <MenuItem onClick={() => setDialog({ holding: h })}>{t.edit}</MenuItem>
                        <MenuItem
                          tone="critical"
                          onClick={() => setDialog({ holding: h, remove: true })}
                        >
                          {t.remove}
                        </MenuItem>
                      </Menu>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing && (
        <InkBar open label={t.unsaved}>
          <InkBarButton disabled={frozen} onClick={done}>
            {t.cancel}
          </InkBarButton>
          <InkBarButton
            variant="primary"
            disabled={command.isPending || invalid || !updates.length}
            onClick={save}
          >
            {t.save}
          </InkBarButton>
        </InkBar>
      )}
      {dialog &&
        (dialog.remove && dialog.holding ? (
          <Confirm
            name={dialog.holding.name}
            description={t.removeHolding}
            close={close}
            submit={() => remove(dialog.holding!.id)}
          />
        ) : (
          <HoldingForm asset={asset} holding={dialog.holding} rates={rates} close={close} />
        ))}
    </section>
  );
}
