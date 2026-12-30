import { z } from 'zod';
import { COMPANY_IDS, type Account as AccountRow } from '../types.js';
import type { DeletedResponse } from './common.js';

export interface AccountNextCharge {
  date: string;
  amount: number;
}

/** Without the reference to its stored credentials, which never leaves the server. */
export type Account = Omit<AccountRow, 'credentialsRef'> & {
  nextCharge: AccountNextCharge | null;
};

export const createAccountSchema = z.object({
  companyId: z.enum(COMPANY_IDS),
  displayName: z.string().min(1).max(100),
  memberId: z.number().int().positive().optional(),
  credentials: z
    .record(z.string().min(1), z.string())
    .refine((obj) => Object.keys(obj).length > 0, 'At least one credential field is required'),
});
export type CreateAccountInput = z.input<typeof createAccountSchema>;

export const updateAccountSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  memberId: z.number().int().positive().optional(),
  isActive: z.boolean().optional(),
  manualLogin: z.boolean().optional(),
  showBrowser: z.boolean().optional(),
  manualScrapeOnly: z.boolean().optional(),
  stalenessDays: z.number().int().min(1).nullable().optional(),
  credentials: z.record(z.string(), z.string()).optional(),
});
export type UpdateAccountInput = z.input<typeof updateAccountSchema>;

export interface AccountsResponse {
  accounts: Account[];
}

export interface AccountResponse {
  account: Account;
}

export interface DeleteAccountResponse extends DeletedResponse {
  id: number;
}

const optionalIsoDate = z
  .union([z.iso.date(), z.literal('')])
  .transform((value) => (value === '' ? undefined : value));

export const accountBalanceHistoryQuerySchema = z.object({
  from: optionalIsoDate.optional(),
  to: optionalIsoDate.optional(),
});
export type AccountBalanceHistoryQuery = {
  from?: string;
  to?: string;
};

export interface AccountBalancePoint {
  date: string;
  balance: number;
}

export interface AccountBalanceHistoryResponse {
  before: AccountBalancePoint | null;
  points: AccountBalancePoint[];
}
