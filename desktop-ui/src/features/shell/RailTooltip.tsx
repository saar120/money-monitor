import type { ReactElement } from 'react';
import { Tooltip, TooltipProvider } from '@/ui/Tooltip';

export interface RailTooltipProps {
  label: string;
  keys?: string;
  children: ReactElement;
}

/** Loaded lazily only when the sidebar narrows into the 60px icon rail. */
export default function RailTooltip({ label, keys, children }: RailTooltipProps) {
  return (
    <TooltipProvider delay={300}>
      <Tooltip content={label} keys={keys} side="inline-end">
        {children}
      </Tooltip>
    </TooltipProvider>
  );
}
