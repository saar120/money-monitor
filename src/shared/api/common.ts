import { z } from 'zod';
import { OWNER_TYPES } from '../types.js';

/**
 * `src/shared/api` says what every HTTP endpoint accepts and returns, once, for both ends:
 * routes validate with the schemas and are type-checked against the responses, and the web UI
 * imports the types. The UI must use `import type`: running Zod there would break its CSP.
 */

export const ownerTypeSchema = z.enum(OWNER_TYPES);
export const accountTypeSchema = z.enum(['bank', 'credit_card']);
/** `true` or `false` in a query string. */
export const queryFlagSchema = z.enum(['true', 'false']).transform((value) => value === 'true');

/** A change to a versioned record. Repeating the same command returns the first outcome. */
export const commandIdentitySchema = z.object({
  commandId: z.string().uuid(),
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
});

/** Every failed response. `current` is the saved record when someone else changed it first. */
export interface ErrorBody {
  error: string;
  code?: string;
  details?: unknown;
  current?: unknown;
}

export interface SuccessResponse {
  success: true;
}

export interface DeletedResponse {
  deleted: true;
}

export interface Pagination {
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}
