import { useEffect, useEffectEvent } from 'react';
import { bridge } from './bridge';
import { usesCommandKey } from './platform';

/** A key pressed with Command on a Mac and Control elsewhere, for example `f` or `Enter`. */
export type ShortcutKey = string;

const names: Partial<Record<string, string>> = { Enter: '↵', ',': ',' };

function commandKeyActive(): boolean {
  const activePlatform =
    typeof document !== 'undefined' ? document.documentElement.dataset.platform : undefined;
  if (activePlatform === 'mac') return true;
  if (activePlatform === 'windows' || activePlatform === 'linux') return false;
  return usesCommandKey;
}

/** What to print beside a menu item: `⌘F` or `Ctrl+F`. */
export function shortcutLabel(key: ShortcutKey): string {
  const name = names[key] ?? key.toUpperCase();
  return commandKeyActive() ? `⌘${name}` : `Ctrl+${name}`;
}

/** The same for `aria-keyshortcuts`. */
export function ariaShortcut(key: ShortcutKey): string {
  return `${commandKeyActive() ? 'Meta' : 'Control'}+${key.length === 1 ? key.toUpperCase() : key}`;
}

export function matchesShortcut(event: KeyboardEvent, key: ShortcutKey): boolean {
  const modifier = usesCommandKey ? event.metaKey : event.ctrlKey;
  const other = usesCommandKey ? event.ctrlKey : event.metaKey;
  if (!modifier || other || event.altKey || event.shiftKey) return false;
  // `code` finds the key by its place, so shortcuts also work on a Hebrew layout.
  return event.key.toLowerCase() === key.toLowerCase() || event.code === `Key${key.toUpperCase()}`;
}

/** Runs `action` on the shortcut, wherever the focus is, until the component goes away. */
export function useShortcut(key: ShortcutKey, action: () => void): void {
  const run = useEffectEvent(action);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || !matchesShortcut(event, key)) return;
      event.preventDefault();
      run();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [key]);
}

/** Runs `action` on Find: Command or Control F in a browser, the Edit menu on the desktop. */
export function useFind(action: () => void): void {
  const run = useEffectEvent(action);
  useShortcut('f', action);
  useEffect(
    () =>
      bridge?.onCommand((command) => {
        if (command === 'find') run();
      }),
    [],
  );
}
