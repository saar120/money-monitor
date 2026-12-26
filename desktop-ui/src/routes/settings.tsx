import { createFileRoute } from '@tanstack/react-router';
import { preload } from '@/api/query-client';
import { settingsQuery } from '@/api/settings';
import { settingsSearch } from '@/features/settings/search';
import { SettingsPage } from '@/features/settings/SettingsPage';
export const Route = createFileRoute('/settings')({
  validateSearch: settingsSearch,
  loader: () => preload(settingsQuery),
  component: SettingsPage,
});
