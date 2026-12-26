import { initialDraft, type Draft } from './edit-account';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { checkAccount, deleteAccount, updateAccount } from '@/api/accounts';
import { ApiError } from '@/api/errors';
import type { Member } from '@/api/members';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { useShortcut } from '@/platform/shortcuts';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { InkBar, InkBarButton } from '@/ui/InkBar';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { Connect } from './Connect';
import { Identity } from './Identity';
import { masked } from './model';
import { Statement } from './Statement';
import { texts } from './texts';

export function EditAccount({
  draft,
  set,
  members,
  finish,
  lock,
  locked,
}: {
  draft: Draft;
  set: (value: Draft) => void;
  members: Member[];
  finish: (deleted?: boolean) => void;
  lock: (value: boolean) => void;
  locked: boolean;
}) {
  const t = useText(texts);
  const format = useFormat();
  const { account: a, fields: f, days, error } = draft;
  const [modal, setModal] = useState<'sign' | 'import'>();
  const [deleteError, setDeleteError] = useState('');
  const update = useMutation({
    ...updateAccount,
    meta: { ...updateAccount.meta, showsOwnError: true },
  });
  const remove = useMutation({
    ...deleteAccount,
    meta: { ...deleteAccount.meta, showsOwnError: true },
  });
  const writing = useRef(false);
  const dirty =
    JSON.stringify(f) !== JSON.stringify(initialDraft(a).fields) || days !== initialDraft(a).days;
  const invalid =
    f.manualScrapeOnly && !!days && (!Number.isSafeInteger(Number(days)) || Number(days) < 1);
  const valid = !!f.displayName.trim() && !invalid && dirty && error !== t.conflict;
  function change(part: Partial<typeof f>) {
    set({ ...draft, fields: { ...f, ...part } });
  }
  async function save() {
    if (!valid || locked || writing.current || modal || draft.confirmDelete) return;
    writing.current = true;
    lock(true);
    try {
      await checkAccount(a);
      await update.mutateAsync({
        id: a.id,
        ...f,
        displayName: f.displayName.trim(),
        memberId: f.memberId ?? undefined,
        stalenessDays: f.manualScrapeOnly && days ? Number(days) : null,
        showBrowser: f.manualLogin || f.showBrowser,
      });
      finish();
    } catch (e) {
      set({ ...draft, error: e instanceof ApiError && e.status === 409 ? t.conflict : t.failure });
    } finally {
      writing.current = false;
      lock(false);
    }
  }
  useShortcut('s', () => void save());
  async function erase() {
    if (locked || writing.current) return;
    writing.current = true;
    lock(true);
    try {
      await checkAccount(a);
      await remove.mutateAsync({ id: a.id, deleteTransactions: true });
      finish(true);
    } catch (e) {
      setDeleteError(e instanceof ApiError && e.status === 409 ? t.conflict : t.failure);
    } finally {
      writing.current = false;
      lock(false);
    }
  }
  function toggle(
    field: 'isActive' | 'manualScrapeOnly' | 'manualLogin' | 'showBrowser',
    label: string,
  ) {
    const browser = field === 'showBrowser' && f.manualLogin;
    return (
      <div className="flex items-center justify-between gap-3">
        <span>{label}</span>
        <Switch
          label={label}
          disabled={locked || browser}
          checked={browser || f[field]}
          onChange={(v) => change({ [field]: v })}
        />
      </div>
    );
  }
  return (
    <section data-edit="" className="@container grid grid-cols-1 gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-heading">{t.edit}</h2>
        <Button variant="quiet" disabled={locked} onClick={() => finish()}>
          {dirty ? t.discard : t.cancel}
        </Button>
      </div>
      <fieldset disabled={locked} className="grid gap-4">
        <Identity
          name={f.displayName}
          owner={f.memberId}
          members={members}
          onName={(displayName) => change({ displayName })}
          onOwner={(memberId) => change({ memberId })}
        />
        <div className="flex flex-wrap gap-x-7 gap-y-2 text-muted">
          {a.accountNumber && (
            <span>
              {t.number} <bdi dir="ltr">{masked(a.accountNumber)}</bdi>
            </span>
          )}
          <span>
            {t.last} ·{' '}
            {a.lastScrapedAt
              ? format.date(a.lastScrapedAt, { year: true }) +
                ' ' +
                new Date(a.lastScrapedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : t.never}
          </span>
        </div>
        {toggle('isActive', t.active)}
        {toggle('manualScrapeOnly', t.manual)}
        {f.manualScrapeOnly && (
          <Field label={t.days} error={invalid ? t.required : undefined}>
            <TextField
              type="number"
              min={1}
              step={1}
              value={days}
              onChange={(e) => set({ ...draft, days: e.target.value })}
            />
          </Field>
        )}
        {['isracard', 'amex'].includes(a.companyId) && toggle('manualLogin', t.login)}
        {toggle('showBrowser', t.browser)}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setModal('sign')}>{t.update}</Button>
          {a.companyId === 'oneZero' && (
            <Button onClick={() => setModal('import')}>{t.importFile}</Button>
          )}
          <Button
            variant="critical"
            onClick={() => {
              setDeleteError('');
              set({ ...draft, confirmDelete: true });
            }}
          >
            {t.remove}
          </Button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-critical">
          {error}
        </p>
      )}
      <InkBar open={dirty} placement="sticky" label={t.dirty}>
        <InkBarButton disabled={locked} onClick={() => finish()}>
          {t.discard}
        </InkBarButton>
        <InkBarButton variant="primary" disabled={!valid || locked} onClick={() => void save()}>
          {t.save}
        </InkBarButton>
      </InkBar>
      {modal === 'sign' && (
        <Connect
          open
          account={a}
          members={members}
          close={() => setModal(undefined)}
          saved={() => {
            setModal(undefined);
            if (!dirty) finish();
          }}
        />
      )}
      {modal === 'import' && <Statement accountId={a.id} close={() => setModal(undefined)} />}
      <Dialog
        open={draft.confirmDelete}
        size="480"
        onOpenChange={(v) => {
          if (!v && !locked) set({ ...draft, confirmDelete: false });
        }}
        footer={
          <>
            <Button disabled={locked} onClick={() => set({ ...draft, confirmDelete: false })}>
              {t.cancel}
            </Button>
            <Button variant="critical" disabled={locked} onClick={() => void erase()}>
              {t.remove}
            </Button>
          </>
        }
        title={t.removeQuestion(a.displayName)}
      >
        <p>{t.loss}</p>
        {deleteError && (
          <p role="alert" className="text-critical">
            {deleteError}
          </p>
        )}
      </Dialog>
    </section>
  );
}
