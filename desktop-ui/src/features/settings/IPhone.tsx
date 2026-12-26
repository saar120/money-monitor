import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { mobileAccessQueries, type MobileAccessControlSnapshot } from '@/api/desktop';
import { bridge } from '@/platform/bridge';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { LoadFailed } from '@/ui/Section';
import { Failure, Toggle } from './controls';
import { texts } from './texts';
export function IPhone() {
  const t = useText(texts);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [qr, setQr] = useState<{ src: string; expires: number; name?: string }>();
  const [now, setNow] = useState(() => Date.now());
  const [remove, setRemove] = useState<{ id: string; name: string }>();
  const desktop = bridge;
  const supported =
    desktop?.platform === 'darwin' &&
    typeof desktop.getMobileAccessState === 'function' &&
    typeof desktop.createMobilePairing === 'function' &&
    typeof desktop.setMobileAccessEnabled === 'function';
  const query = useQuery({
    ...mobileAccessQueries.state(),
    enabled: supported,
    refetchInterval: (query) => (!busy && query.state.data?.enabled ? 2000 : false),
  });
  const state = query.data;
  const requests =
    state?.pendingRequests.filter((item) => item.status === 'pending_approval') ?? [];
  const visible = state?.enabled && requests.length === 0;
  useEffect(() => {
    if (!qr) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (!visible || qr.expires <= time) setQr(undefined);
    };
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [qr, visible]);
  if (!supported || state?.transport.diagnostic === 'platformUnsupported')
    return (
      <GroupedRows>
        <Toggle id="mobile" label={t.allow} checked={false} disabled onChange={() => undefined} />
        <GroupRow label={desktop ? t.mac : t.desktop} />
      </GroupedRows>
    );
  if (!state)
    return query.isError ? (
      <LoadFailed onRetry={() => void query.refetch()} />
    ) : (
      <div className="h-36 animate-pulse rounded-card bg-fill" />
    );
  const { status, diagnostic, publicUrl } = state.transport;
  const connection = !state.enabled
    ? t.off
    : diagnostic === 'tailscaleHTTPSRequired'
      ? t.https
      : diagnostic === 'tailscaleNotReady'
        ? t.connect
        : status === 'stopped' || status === 'disabled'
          ? t.starting
          : status === 'failed'
            ? t.offline
            : t[status];
  async function run(action: () => Promise<MobileAccessControlSnapshot | { status: string }>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const result = await action();
      if ('reason' in result || ('lastActionError' in result && result.lastActionError))
        setFailed(true);
      await query.refetch();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  function pair(id?: string, name?: string) {
    void run(async () => {
      setQr(undefined);
      const result = await desktop?.createMobilePairing(id);
      if (result?.status !== 'created') throw new Error();
      const QRCode = await import('qrcode');
      const src = await QRCode.toDataURL(result.encodedPayload, { width: 232, margin: 4 });
      setNow(Date.now());
      setQr({ src, expires: Date.parse(result.expiresAt), name });
      return result;
    });
  }
  const seconds = qr ? Math.max(0, Math.ceil((qr.expires - now) / 1000)) : 0;
  const date = (value: string) => new Date(value).toLocaleString(document.documentElement.lang);
  return (
    <>
      <GroupedRows>
        <Toggle
          id="mobile"
          label={t.allow}
          checked={state.enabled}
          disabled={busy}
          onChange={(on) => void run(() => desktop.setMobileAccessEnabled(on))}
        />
        <GroupRow
          label={<span id="connection">{connection}</span>}
          trailing={
            state.enabled &&
            status !== 'running' && (
              <Button
                id="retry-mobile"
                disabled={busy}
                onClick={() => void run(() => desktop.retryMobileAccess())}
              >
                {t.retry}
              </Button>
            )
          }
        />
        {(failed || state.lastActionError) && (
          <Failure message={state.lastActionError ? t[state.lastActionError] : t.error} />
        )}
        {publicUrl && (
          <details className="px-4 py-3 text-body">
            <summary>{t.address}</summary>
            <bdi className="select-text">{publicUrl}</bdi>
          </details>
        )}
        {visible && (
          <GroupRow
            label={t.iphone}
            trailing={
              <Button id="pair" disabled={busy || !state.pairingAvailable} onClick={() => pair()}>
                {qr ? t.refresh : t.pair}
              </Button>
            }
          />
        )}
        {requests.map((request) => (
          <div key={request.pairingId} data-request={request.deviceName || t.iphone}>
            <GroupRow
              label={request.deviceName || t.iphone}
              description={`${t.expires} ${date(request.expiresAt)}`}
              trailing={
                <>
                  <Button
                    disabled={busy}
                    onClick={() => void run(() => desktop.rejectMobilePairing(request.pairingId))}
                  >
                    {t.decline}
                  </Button>
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() => void run(() => desktop.approveMobilePairing(request.pairingId))}
                  >
                    {t.approve}
                  </Button>
                </>
              }
            />
          </div>
        ))}
      </GroupedRows>
      {visible && qr && seconds > 0 && (
        <div className="mx-auto grid w-[280px] justify-items-center gap-2 rounded-card bg-raised p-4">
          <img id="pairing" src={qr.src} alt={t.pair} />
          <div className="flex items-center gap-2">
            <svg width="20" height="20" className="-rotate-90 text-accent">
              <circle
                cx="10"
                cy="10"
                r="8"
                stroke="currentColor"
                strokeWidth="2"
                fill="none"
                pathLength="300"
                strokeDasharray={`${seconds} 300`}
              />
            </svg>
            <bdi>
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </bdi>
          </div>
          {qr.name && (
            <p>
              {t.replacement} <bdi>{qr.name}</bdi>
            </p>
          )}
        </div>
      )}
      {state.devices.length > 0 && (
        <GroupedRows>
          {state.devices.map((device) => (
            <div key={device.id} data-device={device.name} data-revoked={Boolean(device.revokedAt)}>
              <GroupRow
                label={<bdi>{device.name}</bdi>}
                description={
                  device.revokedAt ? (
                    <span className="text-critical">
                      {t.revoked} {date(device.revokedAt)}
                    </span>
                  ) : (
                    `${t.used} ${device.lastUsedAt ? date(device.lastUsedAt) : t.never}`
                  )
                }
                trailing={
                  !device.revokedAt && (
                    <>
                      <Button
                        disabled={busy || !state.pairingAvailable || !visible}
                        onClick={() => pair(device.id, device.name)}
                      >
                        {t.replace}
                      </Button>
                      <Button variant="critical" disabled={busy} onClick={() => setRemove(device)}>
                        {t.remove}
                      </Button>
                    </>
                  )
                }
              />
            </div>
          ))}
        </GroupedRows>
      )}
      <ConfirmDialog
        open={Boolean(remove)}
        onOpenChange={(open) => {
          if (!open) setRemove(undefined);
        }}
        title={`${t.remove} ${remove?.name ?? ''}?`}
        consequence={t.revoke}
        confirmLabel={t.remove}
        onConfirm={() => {
          if (remove) void run(() => desktop.revokeMobileDevice(remove.id));
          setRemove(undefined);
        }}
      />
    </>
  );
}
