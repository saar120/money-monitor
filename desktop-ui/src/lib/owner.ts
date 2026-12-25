import type { TransactionPatch } from '@shared/api/transactions';

type Owner = NonNullable<TransactionPatch['owner']>;

/** An owner as one word, for addresses and selects: `shared`, `unassigned` or `member:<id>`. */
export type OwnerKey = string;

export function ownerKey(type: Owner['type'], memberId?: number | null): OwnerKey {
  return type === 'member' ? `member:${memberId}` : type;
}

export function parseOwner(key: OwnerKey): Owner {
  if (key.startsWith('member:')) return { type: 'member', memberId: Number(key.slice(7)) };
  return { type: key === 'shared' ? 'shared' : 'unassigned' };
}
