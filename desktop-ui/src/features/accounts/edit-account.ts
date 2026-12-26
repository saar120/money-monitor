import type { Account } from '@/api/accounts';
export function initialDraft(account: Account) {
  const {
    displayName,
    memberId,
    isActive,
    manualLogin,
    manualScrapeOnly,
    showBrowser,
    stalenessDays,
  } = account;
  return {
    account,
    fields: { displayName, memberId, isActive, manualLogin, manualScrapeOnly, showBrowser },
    days: String(stalenessDays ?? ''),
    error: '',
    confirmDelete: false,
  };
}
export type Draft = ReturnType<typeof initialDraft>;

export function accountChanged(draft: Draft | undefined) {
  if (!draft) return false;
  const original = initialDraft(draft.account);
  return (
    JSON.stringify(draft.fields) !== JSON.stringify(original.fields) || draft.days !== original.days
  );
}
