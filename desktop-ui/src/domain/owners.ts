import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { memberQueries, type Member } from '@/api/members';
import { defineText, useText } from '@/i18n/text';
import { ownerKey, type OwnerKey } from '@/lib/owner';
import type { Option } from '@/ui/Select';

const texts = defineText({
  en: { shared: 'Together', unassigned: 'Unassigned' },
  he: { shared: 'ביחד', unassigned: 'ללא שיוך' },
});

/** `current` keeps a removed person in the list while they still own what is shown. */
export function useOwnerOptions(current?: OwnerKey): Option<OwnerKey>[] {
  return useOptionsOf(useSuspenseQuery(memberQueries.all()).data, current);
}

/** For a page header, which shows before the people load and does without them when they fail. */
export function useScopeOptions(current?: OwnerKey): Option<OwnerKey>[] {
  return useOptionsOf(useQuery(memberQueries.all()).data ?? [], current);
}

function useOptionsOf(members: readonly Member[], current?: OwnerKey): Option<OwnerKey>[] {
  const text = useText(texts);
  return [
    { value: 'shared', label: text.shared },
    ...members
      .map((member) => ({ ...member, value: ownerKey('member', member.id) }))
      .filter(({ isActive, value }) => isActive || value === current)
      .map(({ value, name }) => ({ value, label: name })),
    { value: 'unassigned', label: text.unassigned },
  ];
}
