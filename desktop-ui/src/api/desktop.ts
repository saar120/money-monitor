import type {
  DesktopBridge,
  MobileAccessControlError,
  MobileAccessControlSnapshot,
  MobileAccessPairingActionResult,
  MobileAccessPairingCreationResult,
  MobileAccessPublicDevice,
  MobileAccessStatus,
  UpdateSnapshot,
} from '@shared/desktop-bridge';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { useEffect } from 'react';
import { bridge } from '@/platform/bridge';
import { queryClient } from './query-client';

export type {
  MobileAccessControlError,
  MobileAccessControlSnapshot,
  MobileAccessPairingActionResult,
  MobileAccessPairingCreationResult,
  MobileAccessPublicDevice,
  MobileAccessStatus,
  UpdateSnapshot,
};

/** True when running inside the Electron shell; false in a plain browser. */
export const hasDesktopBridge = bridge !== null;

const updateStateKey = ['updates', 'state'] as const;
const mobileAccessStateKey = ['mobileAccess', 'state'] as const;

function requireBridge(): DesktopBridge {
  if (!bridge) throw new Error('Desktop bridge is not available in a browser');
  return bridge;
}

/** Keeps the newer update snapshot so an out-of-order read never rolls back a live event. */
export function applyUpdateSnapshot(
  current: UpdateSnapshot | null | undefined,
  next: UpdateSnapshot,
): UpdateSnapshot {
  if (!current || next.revision >= current.revision) return next;
  return current;
}

function storeUpdateSnapshot(next: UpdateSnapshot): UpdateSnapshot {
  let stored = next;
  queryClient.setQueryData<UpdateSnapshot | null>(updateStateKey, (current) => {
    stored = applyUpdateSnapshot(current, next);
    return stored;
  });
  return stored;
}

// ── App updates ──

export const updateQueries = {
  /** Current update status, or `null` in a browser where the desktop updater does not exist. */
  state: () =>
    queryOptions({
      queryKey: updateStateKey,
      queryFn: async () => {
        if (!bridge) return null;
        const snapshot = await bridge.getUpdateState();
        return applyUpdateSnapshot(
          queryClient.getQueryData<UpdateSnapshot | null>(updateStateKey),
          snapshot,
        );
      },
      staleTime: Infinity,
    }),

  autoUpdateEnabled: () =>
    queryOptions({
      queryKey: ['updates', 'auto-enabled'],
      queryFn: () => (bridge ? bridge.getAutoUpdateEnabled() : null),
    }),
};

export const checkForUpdates = mutationOptions({
  mutationFn: async () => storeUpdateSnapshot(await requireBridge().checkForUpdates()),
});

export const installUpdate = mutationOptions({
  mutationFn: () => requireBridge().installUpdate(),
});

export const setAutoUpdateEnabled = mutationOptions({
  mutationFn: (enabled: boolean) => requireBridge().setAutoUpdateEnabled(enabled),
  meta: { changes: ['updates'] },
});

// ── Mobile access ──

export const mobileAccessQueries = {
  /** Current mobile access snapshot, or `null` in a browser where pairing does not exist. */
  state: () =>
    queryOptions({
      queryKey: mobileAccessStateKey,
      queryFn: () => (bridge ? bridge.getMobileAccessState() : null),
    }),
};

export const setMobileAccessEnabled = mutationOptions({
  mutationFn: (enabled: boolean) => requireBridge().setMobileAccessEnabled(enabled),
  onSuccess: (snapshot) => queryClient.setQueryData(mobileAccessStateKey, snapshot),
  meta: { changes: ['mobileAccess'] },
});

export const retryMobileAccess = mutationOptions({
  mutationFn: () => requireBridge().retryMobileAccess(),
  onSuccess: (snapshot) => queryClient.setQueryData(mobileAccessStateKey, snapshot),
  meta: { changes: ['mobileAccess'] },
});

export const createMobilePairing = mutationOptions({
  mutationFn: (replacementDeviceId?: string) =>
    requireBridge().createMobilePairing(replacementDeviceId),
  meta: { changes: ['mobileAccess'] },
});

export const approveMobilePairing = mutationOptions({
  mutationFn: (pairingId: string) => requireBridge().approveMobilePairing(pairingId),
  meta: { changes: ['mobileAccess'] },
});

export const rejectMobilePairing = mutationOptions({
  mutationFn: (pairingId: string) => requireBridge().rejectMobilePairing(pairingId),
  meta: { changes: ['mobileAccess'] },
});

export const revokeMobileDevice = mutationOptions({
  mutationFn: (deviceId: string) => requireBridge().revokeMobileDevice(deviceId),
  onSuccess: (snapshot) => queryClient.setQueryData(mobileAccessStateKey, snapshot),
  meta: { changes: ['mobileAccess'] },
});

// ── Bridge events ──

/** Keeps desktop-bridge queries current from native shell events. Call once in `AppShell`. */
export function useDesktopEvents(): void {
  useEffect(() => {
    if (!bridge) return;
    return bridge.onUpdateStatus((snapshot) => {
      storeUpdateSnapshot(snapshot);
    });
  }, []);
}
