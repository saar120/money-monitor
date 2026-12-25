import {
  useMutation,
  type DefaultError,
  type MutateOptions,
  type UseMutationOptions,
  type UseMutationResult,
} from '@tanstack/react-query';
import { useRef } from 'react';
import { outcomeUnknown } from './errors';

export type CommandPayload<TVariables extends { commandId: string }> = Omit<
  TVariables,
  'commandId'
>;

export interface CommandTracker {
  /**
   * Starts a command for `payload` and returns its `commandId`, or `null` if one is already
   * running. Reuses the previous id only when the last attempt had an unknown outcome and the
   * payload is identical.
   */
  begin: (payload: unknown) => string | null;
  /** Marks the running command settled. Keeps its id only when the error has an unknown outcome. */
  settle: (commandId: string, error?: unknown) => void;
  /** Clears any remembered uncertain command. */
  reset: () => void;
  isRunning: () => boolean;
}

/** Stable structural key for command payloads, including `File` and `Blob` inputs. */
export function payloadKey(value: unknown): string {
  return JSON.stringify(normalize(value));
}

function normalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (typeof File !== 'undefined' && value instanceof File) {
    return { __file: [value.name, value.size, value.lastModified, value.type] };
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return { __blob: [value.size, value.type] };
  }
  if (Array.isArray(value)) return value.map(normalize);
  const sorted: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) {
    if (entry !== undefined) sorted[key] = normalize(entry);
  }
  return sorted;
}

/**
 * Tracks command ids across retries of a form submission.
 *
 * - Only one submission may run at a time, so double clicks cannot issue a second id.
 * - After an unknown outcome (lost reply or 5xx), submitting the same payload repeats the same
 *   command id so the server returns the original receipt instead of saving twice.
 * - A different payload, a known rejection (4xx), a success, or `reset()` starts a fresh id.
 */
export function createCommandTracker(
  newId: () => string = () => crypto.randomUUID(),
): CommandTracker {
  let active: { commandId: string; key: string } | null = null;
  let uncertain: { commandId: string; key: string } | null = null;

  return {
    begin(payload) {
      if (active) return null;
      const key = payloadKey(payload);
      const commandId = uncertain && uncertain.key === key ? uncertain.commandId : newId();
      uncertain = null;
      active = { commandId, key };
      return commandId;
    },

    settle(commandId, error) {
      if (active?.commandId !== commandId) return;
      uncertain = error !== undefined && outcomeUnknown(error) ? active : null;
      active = null;
    },

    reset() {
      active = null;
      uncertain = null;
    },

    isRunning: () => active !== null,
  };
}

export type UseCommandResult<
  TData,
  TError,
  TVariables extends { commandId: string },
  TOnMutateResult,
> = Omit<
  UseMutationResult<TData, TError, TVariables, TOnMutateResult>,
  'mutate' | 'mutateAsync'
> & {
  mutate: (
    payload: CommandPayload<TVariables>,
    options?: MutateOptions<TData, TError, TVariables, TOnMutateResult>,
  ) => void;
  mutateAsync: (
    payload: CommandPayload<TVariables>,
    options?: MutateOptions<TData, TError, TVariables, TOnMutateResult>,
  ) => Promise<TData>;
  /** True when the last failure may still have been saved on the server. */
  isOutcomeUnknown: boolean;
};

/**
 * Wraps `useMutation` for forms that send a `commandId`. Creates the id, blocks overlapping
 * submits, and repeats the same id when retrying the same payload after an unknown outcome.
 */
export function useCommand<
  TData = unknown,
  TError = DefaultError,
  TVariables extends { commandId: string } = { commandId: string },
  TOnMutateResult = unknown,
>(
  options: UseMutationOptions<TData, TError, TVariables, TOnMutateResult>,
): UseCommandResult<TData, TError, TVariables, TOnMutateResult> {
  const trackerRef = useRef<CommandTracker | null>(null);
  function getTracker() {
    trackerRef.current ??= createCommandTracker();
    return trackerRef.current;
  }

  const mutation = useMutation({
    ...options,
    mutationFn: async (variables, context) => {
      if (!options.mutationFn) throw new Error('useCommand requires a mutationFn');
      const tracker = getTracker();
      try {
        const result = await options.mutationFn(variables, context);
        tracker.settle(variables.commandId);
        return result;
      } catch (error) {
        tracker.settle(variables.commandId, error);
        throw error;
      }
    },
  });

  function mutate(
    payload: CommandPayload<TVariables>,
    callOptions?: MutateOptions<TData, TError, TVariables, TOnMutateResult>,
  ) {
    const commandId = getTracker().begin(payload);
    if (!commandId) return;
    mutation.mutate({ ...payload, commandId } as TVariables, callOptions);
  }

  function mutateAsync(
    payload: CommandPayload<TVariables>,
    callOptions?: MutateOptions<TData, TError, TVariables, TOnMutateResult>,
  ): Promise<TData> {
    const commandId = getTracker().begin(payload);
    if (!commandId) return Promise.reject(new Error('Command already in progress'));
    return mutation.mutateAsync({ ...payload, commandId } as TVariables, callOptions);
  }

  function reset() {
    getTracker().reset();
    mutation.reset();
  }

  return {
    ...mutation,
    mutate,
    mutateAsync,
    reset,
    isOutcomeUnknown: mutation.isError && outcomeUnknown(mutation.error),
  };
}
