import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { queryClient } from './api/query-client';
import { Direction } from './app/Direction';
import { router } from './app/router';
import { reportSaveErrors } from './app/save-errors';
import { applyLanguage } from './i18n/language';
import { watchAppearance } from './platform/theme';
import './styles.css';
import { Toaster } from './ui/Toaster';

applyLanguage();
watchAppearance();
reportSaveErrors();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Direction>
        <RouterProvider router={router} />
        <Toaster />
      </Direction>
    </QueryClientProvider>
  </StrictMode>,
);
