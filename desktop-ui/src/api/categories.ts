import type {
  CategoriesResponse,
  Category,
  CategoryResponse,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '@shared/api/categories';
import type { DeletedResponse } from '@shared/api/common';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { Category, CreateCategoryInput, UpdateCategoryInput };

export const categoryQueries = {
  all: () =>
    queryOptions({
      queryKey: ['categories'],
      queryFn: ({ signal }) => http.get<CategoriesResponse>('/categories', { signal }),
      select: ({ categories }) => categories,
    }),
};

export const createCategory = mutationOptions({
  mutationFn: (body: CreateCategoryInput) => http.post<CategoryResponse>('/categories', body),
  meta: { changes: ['categories'] },
});

export const updateCategory = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateCategoryInput & { id: number }) =>
    http.patch<CategoryResponse>(`/categories/${id}`, body),
  meta: { changes: ['categories'] },
});

export const deleteCategory = mutationOptions({
  mutationFn: (id: number) => http.delete<DeletedResponse>(`/categories/${id}`),
  meta: { changes: ['categories'] },
});
