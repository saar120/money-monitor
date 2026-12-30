import { z } from 'zod';
import { OWNER_TYPES, type OwnerType } from '../types.js';
import { accountTypeSchema, queryFlagSchema } from './common.js';

export const SUMMARY_GROUP_BY = [
  'category',
  'spending-category',
  'spending-category-month',
  'day',
  'month',
  'account',
  'expense-owner',
  'cashflow',
  'cashflow-detail',
] as const;

export type SummaryGroupBy = (typeof SUMMARY_GROUP_BY)[number];

export const summaryQuerySchema = z.object({
  accountId: z.coerce.number().int().positive().optional(),
  accountType: accountTypeSchema.optional(),
  category: z.string().max(120).optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}/)
    .optional(),
  groupBy: z.enum(SUMMARY_GROUP_BY).default('category'),
  ownerType: z.enum(['all', ...OWNER_TYPES]).optional(),
  ownerMemberId: z.coerce.number().int().positive().optional(),
  expensesOnly: queryFlagSchema.optional(),
});
export type SummaryQuery = Partial<z.output<typeof summaryQuerySchema>>;

export interface CategorySummaryItem {
  category: string;
  totalAmount: number;
  transactionCount: number;
}

export interface MonthSummaryItem {
  month: string;
  totalAmount: number;
  transactionCount: number;
}

export interface DaySummaryItem {
  day: string;
  totalAmount: number;
  transactionCount: number;
}

export interface AccountSummaryItem {
  accountId: number;
  displayName: string;
  companyId: string;
  totalAmount: number;
  transactionCount: number;
}

export interface ExpenseOwnerSummaryItem {
  ownerType: OwnerType;
  ownerMemberId: number | null;
  memberName: string | null;
  totalAmount: number;
  transactionCount: number;
}

export interface CashflowItem {
  month: string;
  income: number;
  expense: number;
}

export interface CategoryAmount {
  category: string;
  amount: number;
}

export interface CashflowDetailData {
  income: CategoryAmount[];
  expenses: CategoryAmount[];
  totalIncome: number;
  totalExpenses: number;
  surplus: number;
}

interface SummaryByGroup {
  category: CategorySummaryItem[];
  'spending-category': CategorySummaryItem[];
  'spending-category-month': MonthSummaryItem[];
  day: DaySummaryItem[];
  month: MonthSummaryItem[];
  account: AccountSummaryItem[];
  'expense-owner': ExpenseOwnerSummaryItem[];
  cashflow: CashflowItem[];
  'cashflow-detail': CashflowDetailData;
}

export interface SummaryResponseFor<G extends SummaryGroupBy> {
  groupBy: G;
  summary: SummaryByGroup[G];
}

export type SummaryResponse = { [G in SummaryGroupBy]: SummaryResponseFor<G> }[SummaryGroupBy];
