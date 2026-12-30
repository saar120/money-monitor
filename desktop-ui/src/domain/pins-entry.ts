import { useText } from '@/i18n/text';
import type { ContextMenuEntry } from '@/platform/context-menu';
import { usePins, type Pin } from './pins';
import { pinTexts } from './pins-texts';

/** The context menu entry that pins a thing, or unpins it. */
export function usePinEntry(): (pin: Pin) => ContextMenuEntry {
  const text = useText(pinTexts);
  const { isPinned, add, remove } = usePins();
  return (pin) =>
    isPinned(pin.kind, pin.id)
      ? { label: text.unpin, run: () => remove(pin.kind, pin.id) }
      : { label: text.pin, run: () => add(pin) };
}
