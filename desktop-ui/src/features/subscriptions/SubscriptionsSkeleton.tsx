import { Skeleton, SkeletonRow } from '@/ui/Skeleton';

/** Loading placeholder matching the hero, calendar card, charges list, and rows below. */
export function SubscriptionsSkeleton() {
  return (
    <div aria-hidden className="grid gap-9">
      <div className="flex flex-col gap-5 min-[940px]:flex-row min-[940px]:items-end min-[940px]:justify-between">
        <div className="grid gap-2">
          <Skeleton rounded="small" className="h-3.5 w-32" />
          <Skeleton rounded="control" className="h-[70px] w-64" />
        </div>
        <div className="flex gap-9 pb-2">
          <div className="grid gap-1.5">
            <Skeleton rounded="small" className="h-3 w-24" />
            <Skeleton rounded="small" className="h-6 w-20" />
          </div>
          <div className="grid gap-1.5">
            <Skeleton rounded="small" className="h-3 w-16" />
            <Skeleton rounded="small" className="h-6 w-24" />
          </div>
        </div>
      </div>

      <div className="grid gap-9 min-[860px]:grid-cols-[minmax(0,1fr)_minmax(300px,340px)]">
        <Skeleton rounded="object" className="h-[clamp(440px,calc(100vh-310px),760px)] w-full" />
        <div className="grid content-start gap-1">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </div>

      <div className="grid gap-1">
        <Skeleton rounded="small" className="mb-2 h-4 w-28" />
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    </div>
  );
}
