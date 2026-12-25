import { cn } from '@/lib/cn';

const radii = {
  small: 'rounded-small',
  control: 'rounded-control',
  tile: 'rounded-tile',
  object: 'rounded-object',
  full: 'rounded-full',
};

interface SkeletonProps {
  rounded?: keyof typeof radii;
  className?: string;
}

/** Calm loading placeholder block that pauses pulse under reduced motion. */
export function Skeleton({ rounded = 'control', className }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse bg-fill motion-reduce:animate-none', radii[rounded], className)}
    />
  );
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden className={cn('grid gap-2', className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          rounded="small"
          className={cn('h-3.5', index === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full')}
        />
      ))}
    </div>
  );
}

/** Row placeholder matching a standard 48px ledger or list row. */
export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('flex h-12 items-center gap-3', className)}>
      <Skeleton rounded="control" className="size-8 shrink-0 squircle" />
      <div className="min-w-0 grow grid gap-1.5">
        <Skeleton rounded="small" className="h-3.5 w-36" />
        <Skeleton rounded="small" className="h-3 w-24" />
      </div>
      <Skeleton rounded="small" className="h-3.5 w-20 shrink-0" />
    </div>
  );
}
