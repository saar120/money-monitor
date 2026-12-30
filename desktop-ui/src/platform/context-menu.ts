import type { ContextMenuItem } from '@shared/desktop-bridge';
import type { MouseEvent } from 'react';
import { bridge } from './bridge';

export type ContextMenuEntry = { label: string; run(): void; disabled?: boolean } | 'separator';

function buildItems(entries: readonly ContextMenuEntry[]): {
  items: ContextMenuItem[];
  actions: Map<string, () => void>;
} {
  const items: ContextMenuItem[] = [];
  const actions = new Map<string, () => void>();

  for (const entry of entries) {
    if (entry === 'separator') {
      const previous = items.at(-1);
      if (previous && previous.type !== 'separator') {
        items.push({ type: 'separator' });
      }
      continue;
    }
    const label = entry.label.trim().slice(0, 200);
    if (!label) continue;
    const id = String(items.length);
    items.push({
      id,
      label,
      ...(entry.disabled ? { enabled: false } : {}),
    });
    actions.set(id, () => entry.run());
  }

  while (items.at(-1)?.type === 'separator') items.pop();
  return { items: items.slice(0, 100), actions };
}

/**
 * A handler that opens a native desktop context menu. Does nothing in a plain browser, so the
 * browser's own menu still works. `target` is what was clicked, for one handler on a whole list.
 */
export function contextMenu(entries: (target: Element) => readonly ContextMenuEntry[]) {
  return (event: MouseEvent) => {
    const { target } = event;
    if (!bridge || !(target instanceof Element)) return;
    const { items, actions } = buildItems(entries(target));
    if (actions.size === 0) return;

    event.preventDefault();
    event.stopPropagation();

    const fromKeyboard = event.clientX === 0 && event.clientY === 0;
    const rect = fromKeyboard ? target.getBoundingClientRect() : undefined;
    const position = rect && { x: rect.left + 8, y: rect.bottom };

    void bridge.showContextMenu(items, position).then((chosen) => {
      if (chosen !== null) actions.get(chosen)?.();
    });
  };
}

export function useContextMenu(entries: () => readonly ContextMenuEntry[]): {
  onContextMenu: (event: MouseEvent) => void;
} {
  return { onContextMenu: contextMenu(entries) };
}
