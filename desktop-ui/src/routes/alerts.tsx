import { createFileRoute } from '@tanstack/react-router';
import { alertQueries } from '@/api/alerts';
import { preloadIfFast } from '@/api/query-client';
import { AlertsPage } from '@/features/alerts/AlertsPage';
export const Route = createFileRoute('/alerts')({
  loader: () => preloadIfFast(alertQueries.settings()),
  component: AlertsPage,
});
