import { useEffect, useEffectEvent } from 'react';

/** Runs `action` on Escape, unless an open popup or the focused field used the key itself. */
export function useEscape(action: () => void): void {
  const run = useEffectEvent(action);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) run();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
