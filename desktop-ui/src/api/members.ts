import type {
  CreateMemberInput,
  Member,
  MemberResponse,
  MembersResponse,
  UpdateMemberInput,
} from '@shared/api/members';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { CreateMemberInput, Member, UpdateMemberInput };

export const memberQueries = {
  /** Everyone, including people who were removed. */
  all: () =>
    queryOptions({
      queryKey: ['members'],
      queryFn: ({ signal }) => http.get<MembersResponse>('/members', { signal }),
      select: ({ members }) => members,
    }),
};

export const createMember = mutationOptions({
  mutationFn: (body: CreateMemberInput) => http.post<MemberResponse>('/members', body),
  meta: { changes: ['members'] },
});

export const updateMember = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateMemberInput & { id: number }) =>
    http.patch<MemberResponse>(`/members/${id}`, body),
  meta: { changes: ['members'] },
});

export const deleteMember = mutationOptions({
  mutationFn: (id: number) => http.delete<MemberResponse>(`/members/${id}`),
  meta: { changes: ['members'] },
});
