import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { defineText, useText } from '@/i18n/text';
import { useLanguage } from '@/i18n/language';
import { shiftMonth, type Month } from '@/lib/month';

export type Command = {
  id: string;
  label: string;
  words?: readonly string[];
  /** Only printed. Whoever publishes the command also answers its key. */
  keys?: string;
  run: () => void;
} & ({ icon: LucideIcon; mark?: never } | { mark: ReactNode; icon?: never });

const empty: readonly Command[] = [];
let current = empty;
const publishers = new Map<object, readonly Command[]>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function publish() {
  current = [...publishers.values()].flat();
  for (const listener of listeners) listener();
}

/** Lists a page's actions in the search window and the `?` sheet while the caller is on screen. */
export function usePageCommands(commands: readonly Command[]) {
  const latest = useRef(commands);
  useLayoutEffect(() => {
    latest.current = commands;
  });
  const [publisher] = useState(() => ({}));
  // Republished only when what is shown changes; `run` always reaches the newest closure.
  const shown = commands.map(({ id, label, keys }) => `${id} ${label} ${keys ?? ''}`).join('\n');
  useLayoutEffect(() => {
    publishers.set(
      publisher,
      latest.current.map((command) => ({
        ...command,
        run: () => latest.current.find(({ id }) => id === command.id)?.run(),
      })),
    );
    publish();
    return () => {
      publishers.delete(publisher);
      publish();
    };
  }, [publisher, shown]);
}

export function useCurrentCommands() {
  return useSyncExternalStore(subscribe, () => current);
}

const monthTexts = defineText({
  en: { previous: 'Previous month', next: 'Next month' },
  he: { previous: 'החודש הקודם', next: 'החודש הבא' },
});

/** Previous and next month for a page with a month title, which answers the arrow keys itself. */
export function useMonthCommands(
  month: Month,
  change: (month: Month) => void,
  { max, shown = true }: { max?: Month; shown?: boolean } = {},
) {
  const text = useText(monthTexts);
  const hebrew = useLanguage() === 'he';
  const previous: Command = {
    id: 'previous-month',
    label: text.previous,
    keys: hebrew ? '→' : '←',
    icon: hebrew ? ChevronRight : ChevronLeft,
    run: () => change(shiftMonth(month, -1)),
  };
  const next: Command = {
    id: 'next-month',
    label: text.next,
    keys: hebrew ? '←' : '→',
    icon: hebrew ? ChevronLeft : ChevronRight,
    run: () => change(shiftMonth(month, 1)),
  };
  const canGoNext = !max || shiftMonth(month, 1) <= max;
  usePageCommands(shown ? (canGoNext ? [previous, next] : [previous]) : []);
}
