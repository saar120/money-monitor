import type { Member } from '@/api/members';
import { useText } from '@/i18n/text';
import { Field } from '@/ui/Field';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { texts } from './texts';
export function Identity({
  members,
  name,
  owner,
  onName,
  onOwner,
}: {
  members: Member[];
  name: string;
  owner: number | null;
  onName: (s: string) => void;
  onOwner: (id: number) => void;
}) {
  const t = useText(texts);
  return (
    <div className="grid grid-cols-1 gap-3 @min-[400px]:grid-cols-2">
      <Field label={t.name}>
        <TextField maxLength={100} value={name} onChange={(e) => onName(e.target.value)} />
      </Field>
      <div className="grid gap-1.5">
        <span className="text-small font-medium text-muted">{t.owner}</span>
        <Select
          label={t.owner}
          placeholder={t.unassigned}
          value={owner ? String(owner) : null}
          options={members
            .filter((m) => m.isActive || m.id === owner)
            .map((m) => ({ label: m.name, value: String(m.id), disabled: !m.isActive }))}
          onChange={(value) => onOwner(Number(value))}
        />
      </div>
    </div>
  );
}
