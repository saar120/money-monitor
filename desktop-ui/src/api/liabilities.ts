import type {
  CreateLiabilityInput,
  Liability,
  UpdateLiabilityInput,
} from '@shared/api/liabilities';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { CreateLiabilityInput, Liability, UpdateLiabilityInput };

export const liabilityQueries = {
  list: (includeInactive = false) =>
    queryOptions({
      queryKey: ['liabilities', 'list', { includeInactive }],
      queryFn: ({ signal }) =>
        http.get<Liability[]>('/liabilities', {
          query: includeInactive ? { includeInactive: true } : undefined,
          signal,
        }),
    }),
};

export const createLiability = mutationOptions({
  mutationFn: (body: CreateLiabilityInput) => http.post<Liability>('/liabilities', body),
  meta: { changes: ['liabilities'] },
});

export const updateLiability = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateLiabilityInput & { id: number }) =>
    http.put<Liability>(`/liabilities/${id}`, body),
  meta: { changes: ['liabilities'] },
});

export const deleteLiability = mutationOptions({
  mutationFn: (id: number) => http.delete<undefined>(`/liabilities/${id}`),
  meta: { changes: ['liabilities'] },
});
