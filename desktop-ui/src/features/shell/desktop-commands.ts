import type { AppCommand } from '@shared/desktop-bridge';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useEffectEvent } from 'react';
import { bridge } from '@/platform/bridge';
import { usesCommandKey } from '@/platform/platform';
import { menuDestinations, numberedDestinations } from './destinations';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function hasBlockingOverlay(): boolean {
  return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"], [role="listbox"]'));
}

/**
 * Carries out native menu commands and keyboard shortcuts (⌘1..9, ⌘,, ⌘K, ⌘⇧S, ⌘[, ⌘]).
 * Calls `onKeyboardNavigate` before programmatic shortcut navigation so transitions stay instant.
 */
export function useDesktopCommands({
  onSync,
  onPalette,
  onKeyboardNavigate,
}: {
  onSync: () => void;
  onPalette?: () => void;
  onKeyboardNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const { history } = useRouter();

  const run = useEffectEvent((command: AppCommand) => {
    switch (command) {
      case 'settings':
        onKeyboardNavigate?.();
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
      default: {
        const destination = command.slice(3) as keyof typeof menuDestinations;
        onKeyboardNavigate?.();
        return void navigate({ to: menuDestinations[destination] });
      }
    }
  });

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const modifier = usesCommandKey ? event.metaKey : event.ctrlKey;
    const other = usesCommandKey ? event.ctrlKey : event.metaKey;
    if (!modifier || other || event.altKey) return;

    // ⌘K / Ctrl+K opens the command palette everywhere except inside another modal dialog.
    if (
      !event.shiftKey &&
      (event.key.toLowerCase() === 'k' || event.code === 'KeyK') &&
      !hasBlockingOverlay()
    ) {
      event.preventDefault();
      onPalette?.();
      return;
    }

    if (isEditableTarget(event.target) || hasBlockingOverlay()) return;

    // ⌘⇧S / Ctrl+Shift+S starts sync.
    if (event.shiftKey && (event.key.toLowerCase() === 's' || event.code === 'KeyS')) {
      event.preventDefault();
      onSync();
      return;
    }

    if (event.shiftKey) return;

    if (event.key === ',' || event.code === 'Comma') {
      event.preventDefault();
      onKeyboardNavigate?.();
      void navigate({ to: '/settings' });
      return;
    }

    if (event.key === '[' || event.code === 'BracketLeft') {
      event.preventDefault();
      history.back();
      return;
    }

    if (event.key === ']' || event.code === 'BracketRight') {
      event.preventDefault();
      history.forward();
      return;
    }

    // ⌘1..9 / Ctrl+1..9 open the nine main sidebar pages in sidebar order.
    if (/^[1-9]$/.test(event.key)) {
      const target = numberedDestinations[Number(event.key) - 1];
      if (!target) return;
      event.preventDefault();
      onKeyboardNavigate?.();
      void navigate({ to: target.to });
    }
  });

  useEffect(() => bridge?.onCommand(run), []);

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
