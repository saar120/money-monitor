import type { DeletedResponse } from '@shared/api/common';
import type {
  ApplyOwnershipQuery,
  ApplyOwnershipResponse,
  CreateOwnershipRuleInput,
  OwnershipRule,
  OwnershipRuleResponse,
  OwnershipRulesResponse,
  UpdateOwnershipRuleInput,
} from '@shared/api/ownership';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type {
  ApplyOwnershipQuery,
  CreateOwnershipRuleInput,
  OwnershipRule,
  UpdateOwnershipRuleInput,
};

export const ownershipQueries = {
  rules: () =>
    queryOptions({
      queryKey: ['ownershipRules'],
      queryFn: ({ signal }) => http.get<OwnershipRulesResponse>('/ownership/rules', { signal }),
      select: ({ rules }) => rules,
    }),
};

export const createOwnershipRule = mutationOptions({
  mutationFn: (body: CreateOwnershipRuleInput) =>
    http.post<OwnershipRuleResponse>('/ownership/rules', body),
  meta: { changes: ['ownershipRules'] },
});

export const updateOwnershipRule = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateOwnershipRuleInput & { id: number }) =>
    http.patch<OwnershipRuleResponse>(`/ownership/rules/${id}`, body),
  meta: { changes: ['ownershipRules'] },
});

export const deleteOwnershipRule = mutationOptions({
  mutationFn: (id: number) => http.delete<DeletedResponse>(`/ownership/rules/${id}`),
  meta: { changes: ['ownershipRules'] },
});

export const applyOwnershipRules = mutationOptions({
  mutationFn: (query: ApplyOwnershipQuery = {}) =>
    http.post<ApplyOwnershipResponse>('/ownership/apply', undefined, { query }),
  meta: { changes: ['transactions'] },
});
