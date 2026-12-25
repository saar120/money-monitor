import { createFileRoute, lazyRouteComponent, notFound } from '@tanstack/react-router';

/** Every component in every state, for whoever builds or reviews a page. Not in the released app. */
export const Route = createFileRoute('/gallery')({
  beforeLoad() {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: import.meta.env.DEV
    ? lazyRouteComponent(() => import('@/features/gallery/GalleryPage'), 'GalleryPage')
    : undefined,
});
