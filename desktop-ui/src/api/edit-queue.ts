import { ApiError, outcomeUnknown } from './errors';

interface Versioned {
  id: number;
  resourceVersion: number;
}

export interface EditCommand<Patch> {
  commandId: string;
  expectedVersion: number;
  patch: Patch;
}

export interface EditFailure {
  /** `conflict`: someone else changed the record. `unknown`: it may have been saved. */
  reason: 'conflict' | 'rejected' | 'unknown';
}

/** What the person asked for and the server has not confirmed yet. */
export interface PendingEdit<Item, Patch> {
  item: Item;
  patch: Patch;
  failure: EditFailure | null;
}

interface Entry<Item, Patch> {
  /** The newest version the server confirmed. */
  item: Item;
  waiting: Patch;
  sent: EditCommand<Patch> | null;
  failure: EditFailure | null;
  running: boolean;
}

/**
 * Saves edits to versioned records, one command at a time for each record.
 *
 * - Edits made during a save are merged and sent next, so quick changes never conflict
 *   with each other.
 * - When a reply is lost, a retry repeats the same command, and the server answers with the
 *   first outcome instead of saving twice.
 * - After a conflict nothing is overwritten by itself: the edit waits for a retry, which then
 *   applies to the newer version.
 *
 * The edits are kept apart from server data. Screens lay them over it when reading, so a refetch
 * cannot undo an unsaved edit and a failure needs no rollback.
 */
export function createEditQueue<Item extends Versioned, Patch extends object>(options: {
  submit: (id: number, command: EditCommand<Patch>) => Promise<Item>;
  /** Called with each confirmed version, before the edit leaves the queue. */
  onSaved: (item: Item, previous: Item) => void;
}) {
  type Edits = ReadonlyMap<number, PendingEdit<Item, Patch>>;

  const entries = new Map<number, Entry<Item, Patch>>();
  const listeners = new Set<() => void>();
  let edits: Edits = new Map();

  function publish() {
    edits = new Map(
      [...entries]
        .filter(([, entry]) => entry.sent ?? !isEmpty(entry.waiting))
        .map(([id, { item, sent, waiting, failure }]) => [
          id,
          { item, patch: { ...sent?.patch, ...waiting }, failure },
        ]),
    );
    for (const listener of listeners) listener();
  }

  function nextCommand(entry: Entry<Item, Patch>) {
    entry.sent = {
      commandId: crypto.randomUUID(),
      expectedVersion: entry.item.resourceVersion,
      patch: entry.waiting,
    };
    entry.waiting = {} as Patch;
    return entry.sent;
  }

  async function run(entry: Entry<Item, Patch>) {
    if (entry.running) return;
    entry.running = true;
    while (!entry.failure && (entry.sent ?? !isEmpty(entry.waiting))) {
      const command = entry.sent ?? nextCommand(entry);
      publish();
      try {
        const saved = await options.submit(entry.item.id, command);
        const previous = entry.item;
        entry.item = saved;
        options.onSaved(saved, previous);
        entry.sent = null;
      } catch (error) {
        entry.failure = { reason: reasonFor(error) };
        if (entry.failure.reason !== 'unknown') {
          // Not saved: the next attempt is a new command, on the version that is there now.
          entry.waiting = { ...command.patch, ...entry.waiting };
          entry.sent = null;
          if (error instanceof ApiError && error.current) entry.item = error.current as Item;
        }
      }
    }
    entry.running = false;
    publish();
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Unsaved edits by record id. A new map after every change. */
    getEdits: () => edits,

    edit: (item: Item, patch: Patch) => {
      const entry = entries.get(item.id) ?? {
        item,
        waiting: {} as Patch,
        sent: null,
        failure: null,
        running: false,
      };
      entries.set(item.id, entry);
      if (item.resourceVersion > entry.item.resourceVersion) entry.item = item;
      entry.waiting = { ...entry.waiting, ...patch };
      publish();
      void run(entry);
    },

    retry: (id: number) => {
      const entry = entries.get(id);
      if (!entry) return;
      entry.failure = null;
      void run(entry);
    },
  };
}

function reasonFor(error: unknown): EditFailure['reason'] {
  if (outcomeUnknown(error)) return 'unknown';
  return (error as ApiError).code === 'mutation_conflict' ? 'conflict' : 'rejected';
}

function isEmpty(patch: object) {
  return Object.keys(patch).length === 0;
}
