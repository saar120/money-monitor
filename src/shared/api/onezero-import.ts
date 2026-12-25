import { z } from 'zod';

export interface OneZeroInvalidRow {
  row: number;
  reason: string;
}

export type OneZeroImportRowStatus = 'new' | 'duplicate' | 'matched' | 'ambiguous';

export interface OneZeroImportPreviewRow {
  row: number;
  date: string;
  description: string;
  amount: number;
  status: OneZeroImportRowStatus;
}

export interface OneZeroImportPreview {
  rowCount: number;
  dateRange: { from: string; to: string } | null;
  newCount: number;
  duplicateCount: number;
  matchedExistingCount: number;
  ambiguousCount: number;
  invalidRows: OneZeroInvalidRow[];
  rows: OneZeroImportPreviewRow[];
}

export interface OneZeroImportCommitResult {
  imported: number;
  linked: number;
  duplicates: number;
}

export const oneZeroCommandIdSchema = z.string().uuid();
