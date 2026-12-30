import { z } from 'zod';
import type { InferSelectModel } from 'drizzle-orm';
import type { liabilities } from '../../db/schema.js';
import { LIABILITY_TYPES } from '../types.js';
import { queryFlagSchema } from './common.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const liabilitiesQuerySchema = z.object({
  includeInactive: queryFlagSchema.default(false),
});
export type LiabilitiesQuery = Partial<z.output<typeof liabilitiesQuerySchema>>;

export const createLiabilitySchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(LIABILITY_TYPES),
  currency: z.string().min(1).max(10).default('ILS'),
  originalAmount: z.number().positive(),
  currentBalance: z.number().min(0),
  interestRate: z.number().optional(),
  startDate: isoDate.optional(),
  notes: z.string().max(500).optional(),
});
export type CreateLiabilityInput = z.input<typeof createLiabilitySchema>;

export const updateLiabilitySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  type: z.enum(LIABILITY_TYPES).optional(),
  currency: z.string().min(1).max(10).optional(),
  originalAmount: z.number().positive().optional(),
  currentBalance: z.number().min(0).optional(),
  interestRate: z.number().nullable().optional(),
  startDate: isoDate.nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});
export type UpdateLiabilityInput = z.input<typeof updateLiabilitySchema>;

export interface Liability extends InferSelectModel<typeof liabilities> {
  currentBalanceIls: number;
}
