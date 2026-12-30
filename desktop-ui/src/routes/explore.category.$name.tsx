import { createFileRoute } from '@tanstack/react-router';
import { preload } from '@/api/query-client';
import { memberQueries } from '@/api/members';
import { categoryQueries } from '@/api/categories';
import { CategoryPage } from '@/features/explore/DetailPage';
import { detailSearch } from '@/features/explore/search';
import { detailQuery } from '@/features/explore/queries';
export const Route = createFileRoute('/explore/category/$name')({
  validateSearch: detailSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps, params }) =>
    preload(memberQueries.all(), categoryQueries.all(), detailQuery(deps, params.name)),
  component: CategoryPage,
});
