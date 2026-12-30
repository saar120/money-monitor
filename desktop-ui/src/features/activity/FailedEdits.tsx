import {
  discardTransactionEdit,
  retryTransactionEdit,
  useTransactionEdits,
  type TransactionEdits,
} from '@/api/transactions';
import { useText } from '@/i18n/text';
import { merchantName } from '@/lib/merchant';
import { Button } from '@/ui/Button';
import { Strip } from '@/ui/Strip';
import { activityTexts } from './texts';

/** Edits that could not be saved. They stay on screen until a retry works or they are discarded. */
export function FailedEdits() {
  const text = useText(activityTexts);
  const failed = [...useTransactionEdits().values()].filter(({ failure }) => failure);
  if (failed.length === 0) return null;

  return (
    <div className="mb-3 grid gap-2">
      {failed.map(
        (edit: TransactionEdits extends ReadonlyMap<number, infer Edit> ? Edit : never) => (
          <Strip
            key={edit.item.id}
            tone="critical"
            role="alert"
            action={
              <div className="flex items-center gap-1.5">
                <Button variant="secondary" onClick={() => retryTransactionEdit(edit.item.id)}>
                  {text.retry}
                </Button>
                <Button variant="quiet" onClick={() => discardTransactionEdit(edit.item.id)}>
                  {text.discard}
                </Button>
              </div>
            }
          >
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <bdi className="font-semibold text-critical">
                {merchantName(edit.item.description)}
              </bdi>
              <span className="text-body">
                {edit.failure?.reason === 'conflict' ? text.changedElsewhere : text.saveFailed}
              </span>
            </div>
          </Strip>
        ),
      )}
    </div>
  );
}
