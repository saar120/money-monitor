import type { LucideIcon } from 'lucide-react';
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';

export type Command = {
  id: string;
  label: string;
  words?: readonly string[];
  keys?: string;
  run: () => void;
} & ({ icon: LucideIcon; mark?: never } | { mark: ReactNode; icon?: never });

const empty: readonly Command[] = [];
let current = empty;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function publish(commands: readonly Command[]) {
  current = commands;
  for (const listener of listeners) listener();
}
export function usePageCommands(commands: readonly Command[]) {
  useLayoutEffect(() => {
    publish(commands);
    return () => {
      if (current === commands) publish(empty);
    };
  }, [commands]);
}
export function useCurrentCommands() {
  return useSyncExternalStore(subscribe, () => current);
}
