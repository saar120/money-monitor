import { useMutation } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { toggleDemoMode } from '@/api/demo';
import { useText } from '@/i18n/text';
import { shellTexts } from './texts';

const LazyRailTooltip = lazy(() => import('./RailTooltip'));

/** Loaded lazily only when sample data mode is active. */
export default function SampleDataStrip({ isRail }: { isRail: boolean }) {
  const text = useText(shellTexts);
  const exit = useMutation(toggleDemoMode);

  function handleExit() {
    if (exit.isPending) return;
    exit.mutate(false);
  }

  if (isRail) {
    const button = (
      <button
        type="button"
        onClick={handleExit}
        disabled={exit.isPending}
        aria-label={text.exitSampleLabel}
        title={text.exitSampleLabel}
        className="mt-1.5 flex h-8 w-full items-center justify-center rounded-item bg-warning/16 text-ink transition-colors duration-120 ease-out hover:bg-warning/24 hover:duration-0 focus-ring disabled:opacity-50 motion-reduce:transition-none"
      >
        <FlaskConical size={15} strokeWidth={1.85} aria-hidden className="text-warning" />
      </button>
    );
    return (
      <Suspense fallback={button}>
        <LazyRailTooltip label={text.exitSampleLabel}>{button}</LazyRailTooltip>
      </Suspense>
    );
  }

  return (
    <div
      role="status"
      className="mt-1.5 flex items-center justify-between gap-2 rounded-item bg-warning/16 px-2.5 py-1.5 text-small text-ink"
    >
      <span className="flex min-w-0 items-center gap-1.5 font-[500]">
        <FlaskConical size={14} strokeWidth={1.9} aria-hidden className="shrink-0 text-warning" />
        <span className="truncate">{text.sampleData}</span>
      </span>
      <button
        type="button"
        onClick={handleExit}
        disabled={exit.isPending}
        className="shrink-0 rounded-small px-1.5 py-0.5 text-small font-[600] text-ink transition-colors duration-120 hover:bg-hover hover:duration-0 focus-ring disabled:opacity-50"
      >
        {text.exitSample}
      </button>
    </div>
  );
}
