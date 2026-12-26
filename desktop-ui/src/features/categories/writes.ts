import { categoryQueries, type Category } from '@/api/categories';
import { ApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
export async function checkCurrent(expected: Category) {
  const categories = await queryClient.query({ ...categoryQueries.all(), staleTime: 0 });
  if (
    JSON.stringify(expected) !== JSON.stringify(categories.find((item) => item.id === expected.id))
  )
    throw new ApiError(409, { error: 'category_changed' });
}
