import { z } from 'zod';
import type { InferSelectModel } from 'drizzle-orm';
import type { categories } from '../../db/schema.js';
import { ownerTypeSchema } from './common.js';

export type Category = InferSelectModel<typeof categories>;

export const createCategorySchema = z.object({
  name: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9_-]+$/, 'Name must be lowercase alphanumeric, dashes, or underscores'),
  label: z.string().min(1).max(100),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  rules: z.string().max(500).optional(),
  defaultOwnerType: ownerTypeSchema.optional(),
  defaultOwnerMemberId: z.number().int().positive().nullable().optional(),
});
export type CreateCategoryInput = z.input<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  label: z.string().min(1).max(100).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  rules: z.string().max(500).nullable().optional(),
  defaultOwnerType: ownerTypeSchema.optional(),
  defaultOwnerMemberId: z.number().int().positive().nullable().optional(),
  ignoredFromStats: z.boolean().optional(),
});
export type UpdateCategoryInput = z.input<typeof updateCategorySchema>;

export interface CategoriesResponse {
  categories: Category[];
}

export interface CategoryResponse {
  category: Category;
}
