import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod/mini';
import { advisorQueries } from '@/api/advisor';
import { preloadIfFast } from '@/api/query-client';
import { AdvisorPage } from '@/features/advisor/AdvisorPage';

export const Route = createFileRoute('/chat')({
  validateSearch: z.object({ chat: z.catch(z.optional(z.uuid()), undefined) }),
  loader: () => preloadIfFast(advisorQueries.sessions()),
  component: AdvisorPage,
});
