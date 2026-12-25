import type { AppCommand } from '@shared/desktop-bridge';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useEffectEvent } from 'react';
import { bridge } from '@/platform/bridge';
import { menuDestinations } from './destinations';

/** Carries out what the person chose in a native menu, a notification or with its shortcut. */
export function useDesktopCommands({ onSync }: { onSync: () => void }) {
  const navigate = useNavigate();
  const { history } = useRouter();

  const run = useEffectEvent((command: AppCommand) => {
    switch (command) {
      case 'settings':
        return void navigate({ to: '/settings' });
      case 'back':
        history.back();
        return;
      case 'forward':
        history.forward();
        return;
      case 'find':
        return; // The page on screen answers this one, with `useFind`.
      case 'sync-accounts':
        onSync();
        return;
      default:
        return void navigate({
          to: menuDestinations[command.slice(3) as keyof typeof menuDestinations],
        });
    }
  });

  useEffect(() => bridge?.onCommand(run), []);
}
