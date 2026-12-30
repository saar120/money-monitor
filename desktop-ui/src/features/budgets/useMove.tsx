import { useMutation, useQueryClient } from '@tanstack/react-query';
import { transferBudget, type TransferBudgetInput } from '@/api/budgets';
import { conflict } from './writes';
import { refresh } from '@/api/resources';
import { formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { toasts } from '@/ui/toast';
import { transfer } from './model';
import { texts } from './texts';

export function useMove() {
  const text = useText(texts);
  const client = useQueryClient();
  const mutation = useMutation({
    ...transferBudget,
    meta: { showsOwnError: true },
    onSettled: () => refresh(client, 'budgets'),
    onError: (error) => {
      toasts.add({
        type: 'critical',
        title: conflict(error) ? text.conflict : text.failed,
      });
    },
  });
  async function move(input: TransferBudgetInput) {
    try {
      const { from, to } = await mutation.mutateAsync(input);
      const amount = formatAmountParts(input.amount, 'ILS', {
        decimals: Number.isInteger(input.amount) ? 0 : 2,
      }).text;
      const id = toasts.add({
        type: 'positive',
        title: (
          <>
            <bdi dir="ltr">{amount}</bdi> {text.moved} <bdi className="break-all">{to.name}</bdi>
          </>
        ),
        actionProps: {
          children: text.undo,
          onClick: () => {
            toasts.close(id);
            mutation.mutate(transfer(to, from, input.amount));
          },
        },
      });
      return true;
    } catch {
      return false;
    }
  }
  return { move, busy: mutation.isPending };
}
export type Move = ReturnType<typeof useMove>;
