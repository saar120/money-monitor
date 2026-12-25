import { createRouter } from '@tanstack/react-router';
import { parseSearch, stringifySearch } from '@/lib/search';
import { routeTree } from '@/routeTree.gen';
import { NotFound } from './NotFound';
import { RouteError } from './RouteError';

export const router = createRouter({
  routeTree,
  parseSearch,
  stringifySearch,
  // A page's data loads when the pointer rests on its link, so the click finds it ready.
  defaultPreload: 'intent',
  defaultPreloadDelay: 30,
  // TanStack Query decides what is fresh. The router only asks it.
  defaultPreloadStaleTime: 0,
  defaultStructuralSharing: true,
  scrollRestoration: true,
  scrollToTopSelectors: ['#main'],
  // Stage 2 styles these. Changing a filter is not a page change, so it never animates the page.
  defaultViewTransition: { types: ({ pathChanged }) => (pathChanged ? ['page'] : false) },
  defaultErrorComponent: RouteError,
  defaultNotFoundComponent: NotFound,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
