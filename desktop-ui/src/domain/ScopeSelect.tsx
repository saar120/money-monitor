import { Users } from 'lucide-react';
import { defineText, useText } from '@/i18n/text';
import type { OwnerKey } from '@/lib/owner';
import { Select } from '@/ui/Select';
import { useScopeOptions } from './owners';

const texts = defineText({
  en: { label: 'Whose money', everyone: 'Everyone' },
  he: { label: 'של מי הכסף', everyone: 'כולם' },
});

const everyone = 'everyone';

/** Whose money the page shows, in its header. Absent means everyone. */
export function ScopeSelect({
  value,
  onChange,
}: {
  value: OwnerKey | undefined;
  onChange: (owner: OwnerKey | undefined) => void;
}) {
  const text = useText(texts);
  const owners = useScopeOptions(value);
  return (
    <Select
      label={text.label}
      look="bare"
      value={value ?? everyone}
      options={[
        {
          value: everyone,
          label: text.everyone,
          icon: <Users size={14} className="text-muted" />,
        },
        ...owners,
      ]}
      onChange={(next) => onChange(next === everyone ? undefined : next)}
      className="h-8 rounded-control px-2.5 text-ink hover:bg-hover"
    />
  );
}
