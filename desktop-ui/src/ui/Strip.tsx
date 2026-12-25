import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  plain: 'bg-fill text-ink',
  warning: 'bg-warning/12 text-warning',
  critical: 'bg-critical/12 text-critical',
  positive: 'bg-positive/12 text-positive',
};

export type StripTone = keyof typeof tones;

function DefaultIcon({ tone }: { tone: StripTone }) {
  if (tone === 'warning') return <AlertTriangle size={15} aria-hidden className="shrink-0" />;
  if (tone === 'critical') return <AlertCircle size={15} aria-hidden className="shrink-0" />;
  if (tone === 'positive') return <CheckCircle2 size={15} aria-hidden className="shrink-0" />;
  return null;
}

interface StripProps {
  tone?: StripTone;
  /** Pass a custom icon, omit for the tone's default status glyph, or pass `null` for none. */
  icon?: ReactNode | null;
  action?: ReactNode;
  role?: 'status' | 'alert';
  children: ReactNode;
  className?: string;
}

/** Flat, squircle status or notice strip (plain, warning, critical, positive). */
export function Strip({ tone = 'plain', icon, action, role, children, className }: StripProps) {
  const resolvedIcon = icon === undefined ? <DefaultIcon tone={tone} /> : icon;
  return (
    <div
      role={role}
      className={cn(
        'flex min-h-11 items-center gap-2.5 rounded-tile px-3.5 py-2 text-body font-medium squircle',
        tones[tone],
        className,
      )}
    >
      {resolvedIcon}
      <div className="min-w-0 grow">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
