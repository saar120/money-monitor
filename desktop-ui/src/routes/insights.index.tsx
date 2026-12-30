import { createFileRoute } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { ReviewPage } from '@/features/review/ReviewPage';
import { id } from '@/lib/search-params';

export const Route = createFileRoute('/insights/')({
  validateSearch: z.object({ transactionId: id }),
  component: ReviewPage,
});
