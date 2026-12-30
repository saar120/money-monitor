import * as z from 'zod/mini';
import { month } from '@/lib/search-params';

/** Viewed calendar month lives in the address so reload and Back keep place. */
export const subscriptionsSearch = z.object({
  month,
});

export type SubscriptionsSearch = z.output<typeof subscriptionsSearch>;
