import type { SettingsResponse, SettingsUpdateInput } from '@/api/settings';
import { useText } from '@/i18n/text';
import { GroupRow } from '@/ui/GroupedRows';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { Button } from '@/ui/Button';
import { Switch } from '@/ui/Switch';
import { texts } from './texts';
export interface Form {
  error?: string;
  saved: SettingsResponse;
  draft: SettingsUpdateInput;
  value: (key: string) => string;
  change: (changes: SettingsUpdateInput) => void;
}
export function Pick({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: (readonly string[])[];
  onChange: (next: string) => void;
}) {
  return (
    <GroupRow
      label={label}
      trailing={
        <span id={id} data-value={value}>
          <Select
            className="max-w-60 min-w-36"
            label={label}
            value={value}
            options={options.map(([key = '', name = '']) => ({ value: key, label: name }))}
            onChange={onChange}
          />
        </span>
      }
    />
  );
}
export function Field({
  form,
  id,
  label,
  min,
  max,
  secret = false,
}: {
  form: Form;
  id: string;
  label: string;
  min?: number;
  max?: number;
  secret?: boolean;
}) {
  const t = useText(texts);
  const mask = form.saved.settings[id];
  const removed = secret && form.draft[id] === '';
  return (
    <GroupRow
      label={label}
      trailing={
        <>
          <TextField
            className="w-48"
            id={id}
            aria-label={label}
            dir="ltr"
            autoComplete="off"
            type={secret ? 'password' : min === undefined ? 'text' : 'number'}
            min={min}
            max={max}
            placeholder={secret ? String(removed ? t.unset : mask || t.unset) : undefined}
            value={secret ? String(form.draft[id] ?? '') : form.value(id)}
            onChange={(event) => {
              const next = event.target.value;
              form.change({ [id]: secret && !next ? String(mask ?? '') : next });
            }}
          />
          {secret && mask && id !== 'CREDENTIALS_MASTER_KEY' ? (
            <Button
              variant="critical"
              onClick={() => form.change({ [id]: removed ? String(mask) : '' })}
            >
              {removed ? t.cancel : t.remove}
            </Button>
          ) : null}
        </>
      }
    />
  );
}
export function Toggle({
  id,
  label,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <GroupRow
      label={label}
      trailing={
        <span id={id}>
          <Switch label={label} checked={checked} onChange={onChange} disabled={disabled} />
        </span>
      }
    />
  );
}
export function Failure({ message }: { message?: string }) {
  const t = useText(texts);
  return (
    <p role="alert" className="px-4 py-2 text-body text-critical">
      {message ?? t.error}
    </p>
  );
}
