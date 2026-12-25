import type { Member, MembersResponse } from '@shared/api/members';
import { queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { Member };

export const memberQueries = {
  /** Everyone, including people who were removed. */
  all: () =>
    queryOptions({
      queryKey: ['members'],
      queryFn: ({ signal }) => http.get<MembersResponse>('/members', { signal }),
      select: ({ members }) => members,
    }),
};
