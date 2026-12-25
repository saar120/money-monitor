import { createFileRoute } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { ComingPage } from '@/features/shell/ComingPage';
import { id } from '@/lib/search-params';

export const Route = createFileRoute('/accounts/')({
  // `add=1` opens the form for a new account.
  validateSearch: z.object({ add: id }),
  component: () => <ComingPage name="accounts" />,
});
