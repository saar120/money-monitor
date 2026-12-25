import { createFileRoute } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { ComingPage } from '@/features/shell/ComingPage';
import { id } from '@/lib/search-params';

export const Route = createFileRoute('/insights/')({
  validateSearch: z.object({ transactionId: id }),
  component: () => <ComingPage name="review" />,
});
