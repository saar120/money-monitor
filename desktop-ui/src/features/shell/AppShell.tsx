import { useMutation } from '@tanstack/react-query';
import { Outlet } from '@tanstack/react-router';
import { useDesktopEvents } from '@/api/desktop';
import { isSyncActive, startSyncAll, useSyncConnection } from '@/api/sync';
import { useDesktopCommands } from './desktop-commands';
import { Sidebar } from './Sidebar';

export function AppShell() {
  useSyncConnection();
  useDesktopEvents();
  const syncAll = useMutation(startSyncAll);
  useDesktopCommands({
    onSync: () => {
      if (!isSyncActive() && !syncAll.isPending) syncAll.mutate();
    },
  });
  return (
    <div className="flex h-full">
      <Sidebar />
      <Outlet />
    </div>
  );
}
