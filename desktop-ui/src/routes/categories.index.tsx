import { createFileRoute } from '@tanstack/react-router';
import { categoryQueries } from '@/api/categories';
import { memberQueries } from '@/api/members';
import { preloadIfFast } from '@/api/query-client';
import { CategoriesPage } from '@/features/categories/CategoriesPage';
export const Route = createFileRoute('/categories/')({
  loader: () => preloadIfFast(categoryQueries.all(), memberQueries.all()),
  component: CategoriesPage,
});
