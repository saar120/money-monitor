import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError } from './api/errors';
import { queryClient } from './api/query-client';
import { Direction } from './app/Direction';
import { preloadPages } from './app/preload-pages';
import { router } from './app/router';
import { reportSaveErrors } from './app/save-errors';
import { watchLanguage } from './i18n/language';
import { watchAppearance } from './platform/theme';
import 'virtual:tokens.css';
import './styles.css';
import { Toaster } from './ui/Toaster';

watchLanguage();
watchAppearance();
reportSaveErrors();
preloadPages();

createRoot(document.getElementById('root')!, {
  onCaughtError(error) {
    // Expected API failures are presented by the Section boundary that caught them.
    if (error instanceof ApiError) return;
    console.error(error);
  },
}).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Direction>
        <RouterProvider router={router} />
        <Toaster />
      </Direction>
    </QueryClientProvider>
  </StrictMode>,
);
