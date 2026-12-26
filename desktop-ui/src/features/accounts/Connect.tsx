import type { CompanyId } from '@shared/types';
import { useMutation } from '@tanstack/react-query';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { useRef, useState } from 'react';
import {
  signInOptions,
  accountQueries,
  checkAccount,
  connectAccount,
  replaceSignIn,
  type Account,
} from '@/api/accounts';
import { ApiError, outcomeUnknown } from '@/api/errors';
import type { Member } from '@/api/members';
import { queryClient } from '@/api/query-client';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Credentials, Providers } from './Credentials';
import { credentials, emptyFields } from './credential-fields';
import { Identity } from './Identity';
import { texts, providerTexts } from './texts';

export function Connect({
  open,
  members,
  account,
  close,
  saved,
}: {
  open: boolean;
  members: Member[];
  account?: Account;
  close: () => void;
  saved: (id: number) => void;
}) {
  const t = useText(texts);
  const { names } = useText(providerTexts);
  const [selected, setSelected] = useState<CompanyId>();
  const [picking, setPicking] = useState(!account);
  const [typed, setTyped] = useState<string>();
  const [owner, setOwner] = useState<number | null>(members.find((m) => m.isActive)?.id ?? null);
  const [pairs, setPairs] = useState(() => emptyFields(account?.companyId ?? ''));
  const [failure, setFailure] = useState<string>();
  const [discard, setDiscard] = useState(false);
  const saving = useRef(false);
  const dirty =
    typed !== undefined ||
    owner !== (members.find((m) => m.isActive)?.id ?? null) ||
    pairs.some(
      (p) => p.value || (!emptyFields(account?.companyId ?? selected ?? '')[0]?.key && p.key),
    );
  const company = account?.companyId ?? selected;
  const name = typed ?? (selected ? names[selected] : '');
  const values = credentials(pairs);
  const valid =
    values &&
    (account ||
      (selected && owner && members.some((m) => m.id === owner && m.isActive) && name.trim()));
  const mutation = useMutation(
    signInOptions(async () => {
      if (!values) throw new Error();
      if (account) {
        await checkAccount(account);
        await replaceSignIn(account.id, values);
        return account.id;
      } else if (selected && owner) {
        const displayName = name.trim();
        const previous = await queryClient.query({ ...accountQueries.all(), staleTime: 0 });
        try {
          const response = await connectAccount({
            displayName,
            companyId: selected,
            memberId: owner,
            credentials: values,
          });
          return response.account.id;
        } catch (error) {
          if (!outcomeUnknown(error)) throw error;
          const now = await queryClient.query({ ...accountQueries.all(), staleTime: 0 });
          const match = now.find(
            (a) =>
              !previous.some((p) => p.id === a.id) &&
              a.companyId === selected &&
              a.memberId === owner &&
              a.displayName === displayName,
          );
          if (!match) throw error;
          return match.id;
        }
      }
      throw new Error();
    }),
  );
  const busy = mutation.isPending;
  const error = failure;
  function requestClose() {
    if (saving.current) return;
    if (dirty) setDiscard(true);
    else close();
  }
  function save() {
    if (!valid || saving.current) return;
    saving.current = true;
    mutation.mutate(undefined, {
      onSuccess(id) {
        setPairs([]);
        mutation.reset();
        saved(id);
      },
      onError(reason) {
        saving.current = false;
        mutation.reset();
        // Keep the draft for another attempt, but release the failed mutation.
        setFailure(reason instanceof ApiError && reason.status === 409 ? t.conflict : t.failure);
      },
    });
  }
  return (
    <>
      <Dialog
        size={account ? '480' : '720'}
        open={open}
        onOpenChange={(v) => {
          if (!v) requestClose();
        }}
        title={account ? t.update : picking ? t.add : selected ? names[selected] : t.add}
        footer={
          !picking && (
            <>
              {!account && (
                <Button
                  disabled={busy}
                  className="me-auto"
                  variant="quiet"
                  onClick={() => setPicking(true)}
                >
                  {t.back}
                </Button>
              )}
              <Button disabled={busy} onClick={requestClose}>
                {t.cancel}
              </Button>
              <Button variant="primary" disabled={!valid || busy} busy={busy} onClick={save}>
                {t.save}
              </Button>
            </>
          )
        }
      >
        {picking ? (
          <Providers
            choose={(id) => {
              if (id !== selected) setPairs(emptyFields(id));
              setSelected(id);
              setPicking(false);
              setFailure(undefined);
            }}
          />
        ) : (
          company && (
            <fieldset disabled={busy} className="@container grid gap-5">
              {!account && (
                <Identity
                  members={members}
                  owner={owner}
                  name={name}
                  onName={setTyped}
                  onOwner={setOwner}
                />
              )}
              <Credentials company={company} pairs={pairs} set={setPairs} />
              {error && (
                <p role="alert" className="text-critical">
                  {error}
                </p>
              )}
            </fieldset>
          )
        )}
      </Dialog>
      <ConfirmDialog
        title={t.discardQuestion}
        consequence={t.dirty}
        confirmLabel={t.discard}
        open={discard}
        onOpenChange={setDiscard}
        onConfirm={() => {
          setPairs([]);
          close();
        }}
      />
    </>
  );
}
