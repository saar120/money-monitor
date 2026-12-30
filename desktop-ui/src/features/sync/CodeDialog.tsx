import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type SyntheticEvent } from 'react';
import { accountQueries } from '@/api/accounts';
import { confirmSyncManualLogin, submitSyncOtp, type SyncChallenge } from '@/api/sync';
import { defineText, useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { TextField } from '@/ui/TextField';

const codeDialogTexts = defineText({
  en: {
    otpTitle: 'Enter verification code',
    otpLabel: 'Verification code',
    otpAccount: (name: string) => `Code for ${name}`,
    submitCode: 'Submit',
    submitting: 'Submitting',
    manualTitle: (name: string) => `Sign in to ${name}`,
    manualBody: 'Finish signing in in the bank window, then press Done to continue.',
    done: 'Done',
    cancel: 'Cancel',
    sendFailed: 'Could not send the code. Try again.',
    confirmFailed: 'Could not continue the sync. Try again.',
    accountFallback: (id: number) => `Account #${id}`,
  },
  he: {
    otpTitle: 'הזנת קוד אימות',
    otpLabel: 'קוד אימות',
    otpAccount: (name: string) => `קוד עבור ${name}`,
    submitCode: 'שליחה',
    submitting: 'שולח',
    manualTitle: (name: string) => `התחברות אל ${name}`,
    manualBody: 'יש להשלים את ההתחברות בחלון הבנק ולאחר מכן ללחוץ סיימתי להמשך.',
    done: 'סיימתי',
    cancel: 'ביטול',
    sendFailed: 'שליחת הקוד נכשלה. נסו שוב.',
    confirmFailed: 'לא ניתן להמשיך בסנכרון. נסו שוב.',
    accountFallback: (id: number) => `חשבון #${id}`,
  },
});

export interface CodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'otp' | 'manual';
  challenge: SyncChallenge;
}

/**
 * Prompts for a bank verification code or waits for manual sign-in during a live sync.
 * Loaded lazily by the shell so Dialog and form controls stay out of the first-load bundle.
 */
export default function CodeDialog({ open, onOpenChange, mode, challenge }: CodeDialogProps) {
  const text = useText(codeDialogTexts);
  const accountsQuery = useQuery(accountQueries.all());
  const accountName =
    accountsQuery.data?.find((acc) => acc.id === challenge.accountId)?.displayName ??
    text.accountFallback(challenge.accountId);

  if (mode === 'manual') {
    return (
      <ManualLoginDialog
        key={challenge.challengeId}
        open={open}
        onOpenChange={onOpenChange}
        challenge={challenge}
        accountName={accountName}
      />
    );
  }

  return (
    <OtpDialog
      key={challenge.challengeId}
      open={open}
      onOpenChange={onOpenChange}
      challenge={challenge}
      accountName={accountName}
    />
  );
}

function OtpDialog({
  open,
  onOpenChange,
  challenge,
  accountName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  challenge: SyncChallenge;
  accountName: string;
}) {
  const text = useText(codeDialogTexts);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = useMutation(submitSyncOtp);

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || submit.isPending) return;
    setError(null);
    submit.mutate(
      {
        accountId: challenge.accountId,
        challengeId: challenge.challengeId,
        code: trimmed,
      },
      {
        onSuccess: () => onOpenChange(false),
        onError: (err) => setError(err instanceof Error ? err.message : text.sendFailed),
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="400"
      title={text.otpTitle}
      description={challenge.message || text.otpAccount(accountName)}
      footer={
        <>
          <Button variant="quiet" disabled={submit.isPending} onClick={() => onOpenChange(false)}>
            {text.cancel}
          </Button>
          <Button
            type="submit"
            form="sync-otp-form"
            variant="primary"
            disabled={code.trim().length === 0 || submit.isPending}
          >
            {submit.isPending ? text.submitting : text.submitCode}
          </Button>
        </>
      }
    >
      <form id="sync-otp-form" onSubmit={handleSubmit} className="grid gap-3 py-1">
        <TextField
          dir="ltr"
          type="text"
          inputMode="numeric"
          data-code-account={accountName}
          autoComplete="one-time-code"
          maxLength={20}
          autoFocus
          aria-label={text.otpLabel}
          invalid={error !== null}
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            if (error) setError(null);
          }}
          className="h-12 text-center text-figure-md tracking-[0.14em] tabular-nums"
        />
        {error && (
          <p role="alert" className="text-small text-critical">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

function ManualLoginDialog({
  open,
  onOpenChange,
  challenge,
  accountName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  challenge: SyncChallenge;
  accountName: string;
}) {
  const text = useText(codeDialogTexts);
  const [error, setError] = useState<string | null>(null);
  const confirm = useMutation(confirmSyncManualLogin);

  function handleConfirm() {
    if (confirm.isPending) return;
    setError(null);
    confirm.mutate(
      { accountId: challenge.accountId, challengeId: challenge.challengeId },
      {
        onSuccess: () => onOpenChange(false),
        onError: (err) => setError(err instanceof Error ? err.message : text.confirmFailed),
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="400"
      title={text.manualTitle(accountName)}
      footer={
        <>
          <Button variant="quiet" disabled={confirm.isPending} onClick={() => onOpenChange(false)}>
            {text.cancel}
          </Button>
          <Button variant="primary" disabled={confirm.isPending} onClick={handleConfirm}>
            {text.done}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 py-1">
        <p className="text-body text-muted">{challenge.message || text.manualBody}</p>
        {error && (
          <p role="alert" className="text-small text-critical">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
