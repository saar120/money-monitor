import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useCommand } from '@/api/command';
import { ApiError } from '@/api/errors';
import { commitOneZeroImport, previewOneZeroImport } from '@/api/onezero-import';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Name } from '@/ui/Name';
import { texts, importErrors } from './texts';

export function Statement({ accountId, close }: { accountId: number; close: () => void }) {
  const t = useText(texts);
  const reasons = useText(importErrors);
  const format = useFormat();
  const preview = useMutation({
    ...previewOneZeroImport,
    meta: { ...previewOneZeroImport.meta, showsOwnError: true },
    gcTime: 0,
  });
  const commit = useCommand({
    ...commitOneZeroImport,
    meta: { ...commitOneZeroImport.meta, showsOwnError: true },
    gcTime: 0,
  });
  const [invalid, setInvalid] = useState(false);
  const busy = preview.isPending || commit.isPending;
  const data = preview.data;
  const issues = data ? data.invalidRows.length + data.ambiguousCount : 0;
  const available = data && data.newCount + data.matchedExistingCount > 0;
  const error = preview.error ?? commit.error;
  function select(file?: File) {
    if (!file || busy) return;
    preview.reset();
    commit.reset();
    const refused = !/\.xlsx?$/i.test(file.name) || file.size > 10 * 1024 * 1024;
    setInvalid(refused);
    if (!refused) preview.mutate({ accountId, file });
  }
  return (
    <Dialog
      title={t.importFile}
      size="720"
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            {t.cancel}
          </Button>
          <Button
            variant="primary"
            busy={commit.isPending}
            disabled={!available || !!issues || commit.isSuccess || busy}
            onClick={() => {
              if (preview.variables && !busy) commit.mutate(preview.variables);
            }}
          >
            {t.confirm}
          </Button>
        </>
      }
    >
      <div className="grid gap-5" data-statement="">
        <label
          className="relative grid h-24 place-items-center rounded-card border border-dashed border-line bg-fill focus-within:outline-2"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            select(e.dataTransfer.files[0]);
          }}
        >
          <input
            type="file"
            aria-label={t.choose}
            className="absolute inset-0 w-full opacity-0"
            disabled={busy}
            accept=".xls,.xlsx"
            onChange={(e) => {
              select(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {preview.variables?.file.name ?? t.choose}
        </label>
        {(invalid || error) && (
          <p role="alert" className="text-critical">
            {invalid
              ? t.invalid
              : error instanceof ApiError
                ? (reasons[error.message] ?? error.message)
                : t.failedImport}
          </p>
        )}
        {commit.data ? (
          <p role="status">
            {t.done} · {commit.data.imported} {t.new} · {commit.data.linked} {t.matched}
          </p>
        ) : (
          data && (
            <>
              <div className="grid grid-cols-4 gap-3">
                {[data.newCount, data.matchedExistingCount, data.duplicateCount, issues].map(
                  (value, i) => (
                    <div key={i}>
                      <div className="text-muted">
                        {[t.new, t.matched, t.duplicate, t.ambiguous][i]}
                      </div>
                      <div data-count="" className="text-figure-md">
                        {value}
                      </div>
                    </div>
                  ),
                )}
              </div>
              {!issues && !available && <p>{t.nothing}</p>}
              {data.invalidRows.map((row) => (
                <p key={row.row} role="alert" data-problem="" className="text-critical">
                  {row.row} · {reasons[row.reason] ?? row.reason}
                </p>
              ))}
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] items-center gap-x-4 gap-y-3">
                {data.rows.map((row) => (
                  <div className="contents" key={row.row}>
                    <span>{row.row}</span>
                    <Name>{row.description}</Name>
                    <span>{format.date(row.date, { year: true })}</span>
                    <Amount value={row.amount} className="justify-self-end" />
                    <span className={row.status === 'ambiguous' ? 'text-critical' : 'text-muted'}>
                      {t[row.status]}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )
        )}
      </div>
    </Dialog>
  );
}
