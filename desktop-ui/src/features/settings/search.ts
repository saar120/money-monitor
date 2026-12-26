import * as z from 'zod/mini';
export const sections = [
  'general',
  'household',
  'advisor',
  'syncing',
  'iphone',
  'telegram',
  'data',
] as const;
export const settingsSearch = z.object({
  section: z.optional(z.catch(z.enum(sections), 'general')),
});
