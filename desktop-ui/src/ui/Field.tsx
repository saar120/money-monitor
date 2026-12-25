import type { ReactNode } from 'react';

/** A visible label over one control. Clicking it focuses the control. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-muted">{label}</span>
      {children}
    </label>
  );
}

export const inputClass = 'h-8 rounded-control border border-line bg-raised px-2 select-text';
