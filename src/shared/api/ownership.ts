import { z } from 'zod';
import type { OwnershipRule } from '../types.js';
import { ownerTypeSchema, queryFlagSchema } from './common.js';

export type { OwnershipRule };

export const ownershipRulesQuerySchema = z.object({
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}/)
    .optional(),
  force: queryFlagSchema.default(false),
});
export type ApplyOwnershipQuery = Partial<z.output<typeof ownershipRulesQuerySchema>>;

export const createOwnershipRuleSchema = z.object({
  name: z.string().min(1).max(100),
  priority: z.number().int().min(0).default(100),
  enabled: z.boolean().default(true),
  accountId: z.number().int().positive().nullable().optional(),
  accountMemberId: z.number().int().positive().nullable().optional(),
  categoryName: z.string().min(1).max(50).nullable().optional(),
  descriptionContains: z.string().min(1).max(200).nullable().optional(),
  minAmount: z.number().nullable().optional(),
  maxAmount: z.number().nullable().optional(),
  targetOwnerType: ownerTypeSchema,
  targetOwnerMemberId: z.number().int().positive().nullable().optional(),
});
export type CreateOwnershipRuleInput = z.input<typeof createOwnershipRuleSchema>;

export const updateOwnershipRuleSchema = createOwnershipRuleSchema.partial();
export type UpdateOwnershipRuleInput = z.input<typeof updateOwnershipRuleSchema>;

export interface OwnershipRulesResponse {
  rules: OwnershipRule[];
}

export interface OwnershipRuleResponse {
  rule: OwnershipRule;
}

export interface ApplyOwnershipResponse {
  updated: number;
}
