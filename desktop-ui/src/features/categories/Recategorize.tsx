import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { recategorizeTransactions } from '@/api/advisor';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { TextField } from '@/ui/TextField';
import { texts } from './texts';
export function Recategorize({ close }: { close: () => void }) {
  const t = useText(texts);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const run = useMutation({
    ...recategorizeTransactions,
    meta: { ...recategorizeTransactions.meta, showsOwnError: true },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !run.isPending) close();
      }}
      title={t.bulk}
      description={t.range}
      footer={
        <Button
          variant="primary"
          disabled={run.isPending || Boolean(end && start > end)}
          onClick={() => run.mutate({ startDate: start || undefined, endDate: end || undefined })}
        >
          {t.bulk}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <label>
          {t.from}
          <TextField
            type="date"
            max={end || undefined}
            disabled={run.isPending}
            value={start}
            onChange={(event) => {
              setStart(event.target.value);
              run.reset();
            }}
          />
        </label>
        <label>
          {t.to}
          <TextField
            type="date"
            min={start || undefined}
            disabled={run.isPending}
            value={end}
            onChange={(event) => {
              setEnd(event.target.value);
              run.reset();
            }}
          />
        </label>
      </div>
      {run.data && <p role="status">{t.done(run.data.categorized)}</p>}
      {run.isError && (
        <p role="alert" className="text-critical">
          {t.bulkFailed}
        </p>
      )}
    </Dialog>
  );
}
