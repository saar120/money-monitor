import {
  discardTransactionEdit,
  retryTransactionEdit,
  useTransactionEdits,
  type TransactionEdits,
} from '@/api/transactions';
import { useText } from '@/i18n/text';
import { merchantName } from '@/lib/merchant';
import { Button } from '@/ui/Button';
import { activityTexts } from './texts';

/** Edits that could not be saved. They stay on screen, and here, until a retry works or they are discarded. */
export function FailedEdits() {
  const text = useText(activityTexts);
  const failed = [...useTransactionEdits().values()].filter(({ failure }) => failure);
  return failed.map(
    (edit: TransactionEdits extends ReadonlyMap<number, infer Edit> ? Edit : never) => (
      <div
        key={edit.item.id}
        role="alert"
        className="flex items-center gap-3 border-b border-line px-6 py-2 text-critical"
      >
        <bdi className="font-medium">{merchantName(edit.item.description)}</bdi>
        <span className="grow">
          {edit.failure?.reason === 'conflict' ? text.changedElsewhere : text.saveFailed}
        </span>
        <Button onClick={() => retryTransactionEdit(edit.item.id)}>{text.retry}</Button>
        <Button onClick={() => discardTransactionEdit(edit.item.id)}>{text.discard}</Button>
      </div>
    ),
  );
}
