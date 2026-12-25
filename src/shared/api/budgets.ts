import { z } from 'zod';
import type { InferSelectModel } from 'drizzle-orm';
import type { budgets } from '../../db/schema.js';
import { queryFlagSchema } from './common.js';

export type BudgetPeriod = 'monthly' | 'yearly';

export const createBudgetSchema = z.object({
  name: z.string().min(1).max(100),
  amount: z.number().positive(),
  period: z.enum(['monthly', 'yearly']).default('monthly'),
  categoryNames: z.array(z.string().min(1)).min(1),
  alertThreshold: z.number().int().min(0).max(100).default(80),
  alertEnabled: z.boolean().default(true),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});
export type CreateBudgetInput = z.input<typeof createBudgetSchema>;

export const updateBudgetSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  amount: z.number().positive().optional(),
  period: z.enum(['monthly', 'yearly']).optional(),
  categoryNames: z.array(z.string().min(1)).min(1).optional(),
  alertThreshold: z.number().int().min(0).max(100).optional(),
  alertEnabled: z.boolean().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
});
export type UpdateBudgetInput = z.input<typeof updateBudgetSchema>;

export const budgetProgressQuerySchema = z.object({
  referenceDate: z.iso.date().optional(),
  monthlyView: queryFlagSchema.optional(),
});
export type BudgetProgressQuery = {
  referenceDate?: string;
  monthlyView?: boolean;
};

export interface Budget extends Omit<InferSelectModel<typeof budgets>, 'period' | 'categoryNames'> {
  period: BudgetPeriod;
  categoryNames: string[];
}

export interface BudgetMonthlyBreakdown {
  month: string;
  spent: number;
  budgeted: number;
  percentage: number;
}

export interface BudgetMonthlyView {
  monthlyBudget: number;
  currentMonth: number;
  expectedSpentByNow: number;
  isOnTrack: boolean;
  breakdown: BudgetMonthlyBreakdown[];
}

export interface BudgetProgress {
  budget: Budget;
  spent: number;
  remaining: number;
  percentage: number;
  isOverBudget: boolean;
  isAlertTriggered: boolean;
  period: { startDate: string; endDate: string };
  monthlyView?: BudgetMonthlyView;
}

export interface BudgetsResponse {
  budgets: Budget[];
}

export interface BudgetResponse {
  budget: Budget;
}

export interface BudgetProgressListResponse {
  progress: BudgetProgress[];
}
