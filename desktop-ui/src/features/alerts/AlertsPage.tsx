import { DraftLeaveGuard } from '@/ui/LeaveGuard';
import { invalidFields } from './validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Ellipsis } from 'lucide-react';
import { useState, useEffect } from 'react';
import {
  alertQueries,
  resetAlertSettings,
  sendTestAlert,
  updateAlertSettings,
  type AlertSettings,
} from '@/api/alerts';
import { queryClient } from '@/api/query-client';
import { useText } from '@/i18n/text';
import { useShortcut } from '@/platform/shortcuts';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { IconButton } from '@/ui/IconButton';
import { InkBar, InkBarButton } from '@/ui/InkBar';
import { Menu, MenuItem } from '@/ui/Menu';
import { Page } from '@/ui/Page';
import { LoadFailed } from '@/ui/Section';
import { Skeleton } from '@/ui/Skeleton';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { texts } from './texts';

function fields(value: AlertSettings) {
  return {
    enabled: value.enabled,
    charge: String(value.largeChargeThreshold),
    change: String(value.unusualSpendingPercent),
    errors: value.reportScrapeErrors,
    summary: value.monthlySummary.enabled,
    day: String(value.monthlySummary.dayOfMonth),
  };
}
type Fields = ReturnType<typeof fields>;
const column = 'mx-auto grid max-w-[640px] gap-6 py-5 pb-24';
export function AlertsPage() {
  const t = useText(texts);
  const query = useQuery({ ...alertQueries.settings(), retryOnMount: false });
  if (query.data) return <Preferences settings={query.data} />;
  return (
    <Page title={t.title}>
      <div className={column}>
        {query.isError ? (
          <LoadFailed onRetry={() => void query.refetch()} />
        ) : (
          <>
            <Skeleton className="h-11" />
            <Skeleton className="mt-6 h-36" />
            <Skeleton className="mt-6 h-24" />
          </>
        )}
      </div>
    </Page>
  );
}
function Preferences({ settings }: { settings: AlertSettings }) {
  const t = useText(texts);
  const [draft, setDraft] = useState<Fields>();
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState<{ failed: boolean; message: string }>();
  const original = fields(settings);
  const value = draft ?? original;
  const dirty = JSON.stringify(value) !== JSON.stringify(original);
  function received(saved: AlertSettings, message: string) {
    queryClient.setQueryData(alertQueries.settings().queryKey, saved);
    setDraft(undefined);
    setNotice({ failed: false, message });
  }
  const save = useMutation({
    ...updateAlertSettings,
    meta: { ...updateAlertSettings.meta, showsOwnError: true },
    onSuccess: (result) => received(result, t.saved),
    onError: () => setNotice({ failed: true, message: t.failed }),
  });
  const reset = useMutation({
    ...resetAlertSettings,
    meta: { ...resetAlertSettings.meta, showsOwnError: true },
    onSuccess: (result) => received(result, t.restored),
    onError: () => setNotice({ failed: true, message: t.resetFailed }),
    onSettled: () => setConfirm(false),
  });
  const test = useMutation({
    ...sendTestAlert,
    meta: { showsOwnError: true },
    onSuccess: () => setNotice({ failed: false, message: t.sent }),
    onError: () => setNotice({ failed: true, message: t.testFailed }),
  });
  function submit() {
    if (!canSave) return;
    setNotice(undefined);
    save.mutate({
      enabled: value.enabled,
      largeChargeThreshold: Number(value.charge),
      unusualSpendingPercent: Number(value.change),
      reportScrapeErrors: value.errors,
      monthlySummary: { enabled: value.summary, dayOfMonth: Number(value.day) },
    });
  }
  useEffect(() => {
    if (!notice || notice.failed) return;
    const timer = setTimeout(() => setNotice(undefined), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  const busy = save.isPending || reset.isPending || test.isPending;
  const disabled = busy || !value.enabled;
  const invalid = invalidFields(value);
  const canSave = dirty && !busy && !confirm && !Object.values(invalid).some(Boolean);
  useShortcut('s', () => {
    if (canSave) submit();
  });
  function update(part: Partial<Fields>) {
    setDraft({ ...value, ...part });
    setNotice(undefined);
  }
  function toggle(key: 'enabled' | 'summary' | 'errors', label: string) {
    return (
      <GroupRow
        label={label}
        trailing={
          <Switch
            label={label}
            disabled={key === 'enabled' ? busy : disabled}
            checked={value[key]}
            onChange={(checked) => update({ [key]: checked })}
          />
        }
      />
    );
  }
  function number(
    key: keyof typeof invalid,
    label: string,
    error: string,
    min: number,
    max?: number,
  ) {
    return (
      <GroupRow
        label={label}
        trailing={
          <div className="grid justify-items-end gap-1">
            <TextField
              className="w-24 text-end tabular-nums"
              aria-label={label}
              type="number"
              dir="ltr"
              min={min}
              max={max}
              step={key === 'day' ? 1 : 'any'}
              disabled={disabled}
              value={value[key]}
              invalid={invalid[key]}
              onChange={(event) => update({ [key]: event.target.value })}
            />
            {invalid[key] && (
              <span role="alert" className="text-small text-critical">
                {error}
              </span>
            )}
          </div>
        }
      />
    );
  }
  return (
    <Page
      title={t.title}
      toolbar={
        <>
          <Button
            disabled={busy || dirty || !value.enabled}
            onClick={() => {
              setNotice(undefined);
              test.mutate();
            }}
          >
            {test.isPending ? t.sending : t.test}
          </Button>
          <Menu
            align="end"
            trigger={
              <IconButton tooltip={false} disabled={busy} label={t.more}>
                <Ellipsis size={16} />
              </IconButton>
            }
          >
            <MenuItem onClick={() => setConfirm(true)}>{t.reset}</MenuItem>
          </Menu>
        </>
      }
    >
      <div className={column}>
        {notice && (
          <p
            data-result
            role={notice.failed ? 'alert' : 'status'}
            className={notice.failed ? 'text-critical' : 'text-muted'}
          >
            {notice.message}
          </p>
        )}
        <GroupedRows>{toggle('enabled', t.on)}</GroupedRows>
        <GroupedRows title={t.sync} className={value.enabled ? '' : 'opacity-50'}>
          {number('charge', t.charge, t.positive, 0)}
          {number('change', t.change, t.percent, 10, 200)}
          {toggle('errors', t.errors)}
        </GroupedRows>
        <GroupedRows title={t.monthly} className={value.enabled ? '' : 'opacity-50'}>
          {toggle('summary', t.summary)}
          {(value.summary || invalid.day) && number('day', t.day, t.date, 1, 28)}
        </GroupedRows>
      </div>
      <DraftLeaveGuard dirty={dirty} />
      <InkBar open={dirty} label={t.dirty}>
        <InkBarButton
          disabled={busy}
          onClick={() => {
            setDraft(undefined);
            setNotice(undefined);
          }}
        >
          {t.discard}
        </InkBarButton>
        <InkBarButton variant="primary" disabled={!canSave} onClick={() => submit()}>
          {t.save}
        </InkBarButton>
      </InkBar>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t.question}
        consequence={t.loss}
        confirmLabel={t.reset}
        busy={busy}
        onConfirm={() => {
          setNotice(undefined);
          reset.mutate();
        }}
      />
    </Page>
  );
}
