import * as z from 'zod/mini';
import { monthAndOwner, month, oneOf } from '@/lib/search-params';
export const historySearch = z.extend(monthAndOwner, {
  range: oneOf('3', '6', '12'),
  end: month,
  diagram: z.catch(
    z.optional(z.string().check(z.regex(/^(?:[1-9]\d{3}-(?:0[1-9]|1[0-2])|30|90|180|365)$/))),
    undefined,
  ),
});
export const detailSearch = z.extend(monthAndOwner, {
  category: z.catch(z.optional(z.string()), undefined),
  range: oneOf('3', '6', '12'),
});
export type HistorySearch = z.output<typeof historySearch>;
export type DetailSearch = z.output<typeof detailSearch>;
