import type { CategoriesResponse, Category } from '@shared/api/categories';
import { queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { Category };

export const categoryQueries = {
  all: () =>
    queryOptions({
      queryKey: ['categories'],
      queryFn: ({ signal }) => http.get<CategoriesResponse>('/categories', { signal }),
      select: ({ categories }) => categories,
    }),
};
