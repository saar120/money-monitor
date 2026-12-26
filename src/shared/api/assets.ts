import { z } from 'zod';
import type { InferSelectModel } from 'drizzle-orm';
import type { assetMovements } from '../../db/schema.js';
import { ASSET_TYPES, HOLDING_TYPES, LIQUIDITY_TYPES, MOVEMENT_TYPES } from '../types.js';
import { queryFlagSchema } from './common.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ── Assets ──

export const assetsQuerySchema = z.object({
  includeInactive: queryFlagSchema.default(false),
});
export type AssetsQuery = Partial<z.output<typeof assetsQuerySchema>>;

export const createAssetSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(ASSET_TYPES),
  institution: z.string().max(100).optional(),
  currency: z.string().min(1).max(10).default('ILS'),
  liquidity: z.enum(LIQUIDITY_TYPES).default('liquid'),
  linkedAccountId: z.number().int().positive().optional(),
  notes: z.string().max(500).optional(),
  initialValue: z.number().min(0).optional(),
  initialCostBasis: z.number().min(0).optional(),
});
export type CreateAssetInput = z.input<typeof createAssetSchema>;

export const updateAssetSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  type: z.enum(ASSET_TYPES).optional(),
  institution: z.string().max(100).nullable().optional(),
  currency: z.string().min(1).max(10).optional(),
  liquidity: z.enum(LIQUIDITY_TYPES).optional(),
  linkedAccountId: z.number().int().positive().nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});
export type UpdateAssetInput = z.input<typeof updateAssetSchema>;

export const updateAssetValueSchema = z.object({
  currentValue: z.number().min(0),
  contribution: z.number().min(0).optional(),
  date: isoDate.optional(),
  notes: z.string().max(500).optional(),
});
export type UpdateAssetValueInput = z.input<typeof updateAssetValueSchema>;

export const recordRentSchema = z.object({
  amount: z.number().positive(),
  date: isoDate.optional(),
  notes: z.string().max(500).optional(),
});
export type RecordRentInput = z.input<typeof recordRentSchema>;

export const snapshotsQuerySchema = z.object({
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
});
export type SnapshotsQuery = z.input<typeof snapshotsQuerySchema>;

// ── Holdings ──

export const createHoldingSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(HOLDING_TYPES),
  currency: z.string().min(1).max(10),
  quantity: z.number().min(0),
  costBasis: z.number().min(0).default(0),
  lastPrice: z.number().optional(),
  notes: z.string().max(500).optional(),
});
export type CreateHoldingInput = z.input<typeof createHoldingSchema>;

export const updateHoldingSchema = z.object({
  quantity: z.number().min(0).optional(),
  costBasis: z.number().min(0).optional(),
  lastPrice: z.number().nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});
export type UpdateHoldingInput = z.input<typeof updateHoldingSchema>;

export const holdingPricesCommandSchema = z
  .object({
    commandId: z.string().uuid(),
    updates: z
      .array(
        z
          .object({
            id: z.number().int().positive(),
            expectedVersion: z.number().int().positive(),
            quantity: z.number().finite().nonnegative(),
            lastPrice: z.number().finite().nonnegative().nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(100)
      .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
  })
  .strict();
export type HoldingPricesCommand = z.input<typeof holdingPricesCommandSchema>;

// ── Movements ──

export const createMovementSchema = z.object({
  holdingId: z.number().int().positive().optional(),
  date: isoDate,
  type: z.enum(MOVEMENT_TYPES),
  quantity: z.number(),
  currency: z.string().min(1).max(10),
  pricePerUnit: z.number().positive().optional(),
  sourceAmount: z.number().positive().optional(),
  sourceCurrency: z.string().min(1).max(10).optional(),
  notes: z.string().max(500).optional(),
});
export type CreateMovementInput = z.input<typeof createMovementSchema>;

export const movementQuerySchema = z.object({
  holdingId: z.coerce.number().int().positive().optional(),
  type: z.enum(MOVEMENT_TYPES).optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(50),
});
export type MovementQuery = Partial<z.output<typeof movementQuerySchema>>;

// ── Responses ──

export interface Holding {
  id: number;
  resourceVersion: number;
  name: string;
  type: string;
  currency: string;
  quantity: number;
  costBasis: number;
  lastPrice: number | null;
  lastPriceDate: string | null;
  currentValue: number;
  currentValueIls: number;
  gainLoss: number;
  gainLossPercent: number | null;
  stale: boolean;
  notes: string | null;
}

export interface Asset {
  id: number;
  name: string;
  type: string;
  currency: string;
  institution: string | null;
  liquidity: string;
  linkedAccountId: number | null;
  linkedAccountName: string | null;
  isActive: boolean;
  notes: string | null;
  holdings: Holding[];
  totalValueIls: number;
  totalInvestedIls: number | null;
  totalReturnIls: number | null;
  totalRentEarned: number | null;
}

export interface HoldingPricesCommandResponse {
  commandId: string;
  asset: Asset;
}

export interface AssetSnapshot {
  date: string;
  totalValue: number | null;
  totalValueIls: number;
}

export interface AssetSnapshotsResponse {
  snapshots: AssetSnapshot[];
}

export type MovementRow = Omit<InferSelectModel<typeof assetMovements>, 'removedCostBasis'>;

export interface Movement extends MovementRow {
  holdingName: string | null;
}

export interface MovementsResponse {
  movements: Movement[];
  total: number;
}
