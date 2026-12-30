import { Skeleton, SkeletonRow } from '@/ui/Skeleton';

/** Loading placeholder matching Home's exact hero, strip, card and side column geometry. */
export function HomeSkeleton() {
  return (
    <div aria-busy="true">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="grid gap-2">
          <Skeleton rounded="small" className="h-4 w-28" />
          <Skeleton rounded="control" className="h-[72px] w-72" />
          <Skeleton rounded="small" className="h-4 w-48" />
        </div>
        <div className="flex gap-9 pb-1">
          <div className="grid gap-1.5">
            <Skeleton rounded="small" className="h-3.5 w-14" />
            <Skeleton rounded="small" className="h-6 w-28" />
          </div>
          <div className="grid gap-1.5">
            <Skeleton rounded="small" className="h-3.5 w-14" />
            <Skeleton rounded="small" className="h-6 w-28" />
          </div>
          <div className="grid gap-1.5">
            <Skeleton rounded="small" className="h-3.5 w-16" />
            <Skeleton rounded="small" className="h-6 w-24" />
          </div>
        </div>
      </div>

      <Skeleton rounded="control" className="my-5 h-[38px] w-full" />

      <div className="grid grid-cols-1 gap-9 min-[920px]:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <Skeleton rounded="control" className="mb-3.5 h-8 w-44" />
          <Skeleton rounded="object" className="h-[460px] w-full" />
        </div>
        <div className="grid content-start gap-2 pt-1">
          <Skeleton rounded="small" className="h-4 w-24" />
          <SkeletonRow />
          <SkeletonRow />
          <Skeleton rounded="small" className="mt-3 h-4 w-20" />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </div>
    </div>
  );
}
