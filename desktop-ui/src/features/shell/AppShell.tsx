import { Outlet } from '@tanstack/react-router';
import { useDesktopCommands } from './desktop-commands';
import { Sidebar } from './Sidebar';

export function AppShell() {
  // Stage 3 starts a sync of every account here.
  useDesktopCommands({ onSync: () => undefined });
  return (
    <div className="flex h-full">
      <Sidebar />
      <Outlet />
    </div>
  );
}
