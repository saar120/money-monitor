import * as z from 'zod/mini';
import { text } from '@/lib/search-params';
import { createFileRoute } from '@tanstack/react-router';
import { categoryQueries } from '@/api/categories';
import { memberQueries } from '@/api/members';
import { preloadIfFast } from '@/api/query-client';
import { CategoriesPage } from '@/features/categories/CategoriesPage';
export const Route = createFileRoute('/categories/')({
  validateSearch: z.object({ category: text }),
  loader: () => preloadIfFast(categoryQueries.all(), memberQueries.all()),
  component: CategoriesPage,
});
