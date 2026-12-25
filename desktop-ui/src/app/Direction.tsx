import { DirectionProvider } from '@base-ui/react/direction-provider';
import type { ReactNode } from 'react';
import { useLanguage } from '@/i18n/language';

/** Popups render outside the page, so they need to be told which way the language runs. */
export function Direction({ children }: { children: ReactNode }) {
  return (
    <DirectionProvider direction={useLanguage() === 'he' ? 'rtl' : 'ltr'}>
      {children}
    </DirectionProvider>
  );
}
