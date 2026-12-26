import { useMutation, type UseMutationOptions } from '@tanstack/react-query';

/** A write whose form shows the failure itself. */
export function useWrite<T, V>(options: UseMutationOptions<T, Error, V>) {
  return useMutation({ ...options, meta: { ...options.meta, showsOwnError: true } }).mutateAsync;
}
