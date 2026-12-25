import { createFileRoute } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { ComingPage } from '@/features/shell/ComingPage';
import { month } from '@/lib/search-params';

export const Route = createFileRoute('/budgets')({
  validateSearch: z.object({ month }),
  component: () => <ComingPage name="budgets" />,
});
