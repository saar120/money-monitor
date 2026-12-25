import { Skeleton } from '@/ui/Skeleton';

const widths = [
  'w-40',
  'w-28',
  'w-36',
  'w-24',
  'w-44',
  'w-32',
  'w-28',
  'w-36',
  'w-40',
  'w-32',
  'w-24',
  'w-36',
] as const;

/** Twelve row skeletons with the exact geometry of the ledger (day headers + 44px rows). */
export function LedgerSkeleton() {
  return (
    <div aria-hidden className="flex flex-col pt-3">
      {widths.map((nameWidth, index) => (
        <div key={index}>
          {(index === 0 || index === 3 || index === 7) && (
            <div className={`flex h-8 items-center justify-between ${index > 0 ? 'mt-4' : ''}`}>
              <Skeleton rounded="small" className="h-3.5 w-24" />
              <Skeleton rounded="small" className="h-3.5 w-16" />
            </div>
          )}
          <div className="flex h-11 items-center gap-3">
            <Skeleton rounded="control" className="size-7 shrink-0" />
            <div className="min-w-0 grow">
              <Skeleton rounded="small" className={`h-3.5 ${nameWidth}`} />
            </div>
            <div className="w-[136px] shrink-0 @max-[460px]:hidden">
              <Skeleton rounded="small" className="h-3.5 w-20" />
            </div>
            <div className="w-[88px] shrink-0 @max-[600px]:hidden">
              <Skeleton rounded="small" className="h-3.5 w-14" />
            </div>
            <div className="flex w-[116px] shrink-0 justify-end">
              <Skeleton rounded="small" className="h-3.5 w-16" />
            </div>
            <div className="w-7 shrink-0" />
          </div>
        </div>
      ))}
    </div>
  );
}
