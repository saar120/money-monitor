import { useSuspenseQuery } from '@tanstack/react-query';
import { memberQueries } from '@/api/members';
import { defineText, useText } from '@/i18n/text';
import { ownerKey, type OwnerKey } from '@/lib/owner';
import type { Option } from '@/ui/Select';

const texts = defineText({
  en: { shared: 'Together', unassigned: 'Unassigned' },
  he: { shared: 'ביחד', unassigned: 'ללא שיוך' },
});

/** `current` keeps a removed person in the list while they still own what is shown. */
export function useOwnerOptions(current?: OwnerKey): Option<OwnerKey>[] {
  const text = useText(texts);
  const { data: members } = useSuspenseQuery(memberQueries.all());
  return [
    { value: 'shared', label: text.shared },
    ...members
      .map((member) => ({ ...member, value: ownerKey('member', member.id) }))
      .filter(({ isActive, value }) => isActive || value === current)
      .map(({ value, name }) => ({ value, label: name })),
    { value: 'unassigned', label: text.unassigned },
  ];
}
