import { Clock } from 'lucide-react';
import { defineText, useText } from '@/i18n/text';

const texts = defineText({ en: { late: 'Late' }, he: { late: 'באיחור' } });

/** Beside an expected charge whose day has passed. */
export function LateLabel() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 font-[550] whitespace-nowrap text-warning">
      <Clock size={12} strokeWidth={2.4} aria-hidden />
      {useText(texts).late}
    </span>
  );
}
