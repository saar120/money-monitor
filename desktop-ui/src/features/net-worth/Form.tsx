import { useState, useRef, type ReactNode } from 'react';
import { outcomeUnknown } from '@/api/errors';
import { useText } from '@/i18n/text';
import { Field } from '@/ui/Field';
import { TextField } from '@/ui/TextField';
import { Dialog } from '@/ui/Dialog';
import { Button } from '@/ui/Button';
import { Strip } from '@/ui/Strip';
import { Select } from '@/ui/Select';
import { texts, label } from './texts';

export function Form({
  title,
  close,
  submit,
  disabled,
  critical,
  unique,
  children,
  extra,
}: {
  title: string;
  close: () => void;
  submit: () => Promise<unknown>;
  disabled?: boolean;
  critical?: boolean;
  unique?: boolean;
  children: ReactNode;
  extra?: ReactNode;
}) {
  const t = useText(texts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const lock = useRef(false);
  async function save() {
    if (lock.current || disabled || blocked) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await submit();
      close();
    } catch (e) {
      // Movements have no command receipts. Never repeat a possibly accepted submission.
      if (unique && outcomeUnknown(e)) {
        setBlocked(true);
        setError(t.uncertain);
      } else setError(e instanceof Error ? e.message : t.retry);
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      size="480"
      title={title}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-4">
          {children}
          {error && (
            <Strip tone="critical" role="alert">
              {error}
            </Strip>
          )}
          <div className="mt-1 flex items-center justify-end gap-2">
            {extra && <div className="me-auto">{extra}</div>}
            <Button type="button" variant="quiet" onClick={close}>
              {t.cancel}
            </Button>
            <Button
              type="submit"
              busy={busy}
              disabled={disabled || blocked}
              variant={critical ? 'criticalSolid' : 'primary'}
            >
              {critical ? t.remove : t.save}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
export function Input({
  name,
  value,
  set,
  number,
  limit = 100,
  required,
  positive,
  unit,
}: {
  name: string;
  value: string;
  set: (v: string) => void;
  number?: boolean;
  limit?: number;
  required?: boolean;
  positive?: boolean;
  unit?: string;
}) {
  return (
    <Field label={name}>
      <TextField
        aria-label={name}
        dir={number ? 'ltr' : 'auto'}
        type={number ? 'number' : 'text'}
        step={number ? 'any' : undefined}
        min={number ? (positive ? 0.00000001 : 0) : undefined}
        maxLength={limit}
        required={required}
        value={value}
        trailing={unit}
        onChange={(e) => set(e.target.value)}
      />
    </Field>
  );
}
export function Pick<T extends string>({
  name,
  value,
  set,
  choices,
}: {
  name: string;
  value: T;
  set: (v: T) => void;
  choices: readonly T[];
}) {
  const t = useText(texts);
  return (
    <Field label={name}>
      <Select
        label={name}
        value={value}
        options={choices.map((key) => ({ value: key, label: label(t.types, key) }))}
        onChange={set}
      />
    </Field>
  );
}
export function Notes({ value, set }: { value: string; set: (value: string) => void }) {
  const t = useText(texts);
  return <Input name={t.notes} value={value} set={set} limit={500} />;
}
export function Confirm({
  name,
  description,
  close,
  submit,
}: {
  name: string;
  description: string;
  close: () => void;
  submit: () => Promise<unknown>;
}) {
  const t = useText(texts);
  return (
    <Form title={t.remove + ' · ' + name} close={close} submit={submit} critical>
      <p>{description}</p>
    </Form>
  );
}
