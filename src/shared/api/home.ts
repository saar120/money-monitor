import { z } from 'zod';

const amount = z.number().nullable();
const category = z.object({ category: z.string(), amount: z.number() });
export const homeFinanceSchema = z.object({
  saved: amount,
  yearSaved: amount,
  capacity: amount,
  free: amount,
  posted: z
    .object({ credits: z.number(), debits: z.number(), previousDebits: z.number() })
    .optional(),
  received: z.number(),
  netSpent: z.number(),
  expected: z.number(),
  pending: z.number(),
  recurring: z.number(),
  categories: z.array(category),
  pair: z.object({ from: z.string(), to: z.string(), ids: z.array(z.number()) }).nullable(),
  upcoming: z.array(
    z.object({
      date: z.string(),
      name: z.string(),
      amount: z.number(),
      category: z.string().nullable(),
      kind: z.enum(['salary', 'pending', 'bill']),
    }),
  ),
  daily: z.array(
    z.object({
      day: z.number(),
      value: z.number(),
      saved: z.number(),
      yearSaved: amount,
      categories: z.array(category),
    }),
  ),
  forecast: z.array(z.object({ day: z.number(), value: z.number() })),
});
export type HomeFinance = z.infer<typeof homeFinanceSchema>;
